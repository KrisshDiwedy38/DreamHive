"""What the tests share."""

from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User

PASSWORD = 'correct-horse-battery'


# The real password hasher is slow on purpose. The tests don't need that.
@override_settings(PASSWORD_HASHERS=['django.contrib.auth.hashers.MD5PasswordHasher'])
class ApiTestCase(TestCase):
    def person(self, name):
        return User.objects.create_user(
            f'{name}@example.com', name, PASSWORD, email_confirmed_at=timezone.now())

    def logged_in(self, user):
        client = APIClient()
        client.force_authenticate(user)
        return client
