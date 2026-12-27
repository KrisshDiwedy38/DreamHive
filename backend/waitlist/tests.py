from django.test import override_settings
from django.utils import timezone

from common.testing import PASSWORD, ApiTestCase

from .models import WaitlistEntry


@override_settings(SIGNUP_REQUIRES_INVITE=True)
class InviteTests(ApiTestCase):
    def sign_up(self):
        return self.client.post('/api/auth/signup', {
            'display_name': 'Mia', 'username': 'mia', 'email': 'mia@example.com',
            'password': PASSWORD, 'time_zone': 'UTC',
        }, content_type='application/json').status_code

    def join(self, **fields):
        WaitlistEntry.objects.create(
            first_name='Mia', last_name='B', email='mia@example.com', **fields)

    def test_not_on_the_list(self):
        self.assertEqual(self.sign_up(), 400)

    def test_on_the_list_but_not_invited(self):
        self.join()
        self.assertEqual(self.sign_up(), 400)

    def test_invited(self):
        self.join(invited_at=timezone.now())
        self.assertEqual(self.sign_up(), 201)
