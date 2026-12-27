import re

from django.core import mail

from common.testing import PASSWORD, ApiTestCase


class ChangeEmailTests(ApiTestCase):
    def setUp(self):
        self.user = self.person('mia')
        self.client = self.logged_in(self.user)

    def ask_for_link(self):
        """Ask to switch to a new address, and return the token from the email."""
        response = self.client.post(
            '/api/me/email', {'email': 'new@example.com', 'current_password': PASSWORD},
            format='json')
        self.assertEqual(response.status_code, 200)
        return re.search(r'token=(\S+)', mail.outbox[-1].body)[1]

    def open_link(self, token):
        response = self.client.post('/api/auth/verify-email', {'token': token}, format='json')
        self.user.refresh_from_db()
        return response

    def test_link_changes_the_email_and_tells_the_old_address(self):
        self.assertEqual(self.open_link(self.ask_for_link()).status_code, 200)
        self.assertEqual(self.user.email, 'new@example.com')
        self.assertEqual(mail.outbox[-1].to, ['mia@example.com'])

    def test_link_dies_when_the_password_changes(self):
        token = self.ask_for_link()
        response = self.client.post(
            '/api/me/password',
            {'current_password': PASSWORD, 'password': 'another-long-password'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.open_link(token).status_code, 400)
        self.assertEqual(self.user.email, 'mia@example.com')
