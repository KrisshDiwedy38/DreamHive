from base64 import b64encode

from .testing import ApiTestCase


class BrokenInputTests(ApiTestCase):
    def setUp(self):
        self.client = self.logged_in(self.person('mia'))

    def test_json_nested_too_deep(self):
        response = self.client.post(
            '/api/todos', '[' * 100_000 + ']' * 100_000, content_type='application/json')
        self.assertEqual(response.status_code, 400)

    def test_half_an_emoji(self):
        # The rate limit reads the email before any field gets checked.
        response = self.client.post(
            '/api/auth/login', r'{"email": "\ud83d", "password": "x"}',
            content_type='application/json')
        self.assertEqual(response.status_code, 400)

    def test_changed_cursor(self):
        cursor = b64encode(b'p=not-a-number').decode()
        response = self.client.get('/api/notifications', {'cursor': cursor})
        self.assertEqual(response.status_code, 404)
