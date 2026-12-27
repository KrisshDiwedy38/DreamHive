from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.test import override_settings

from common.testing import ApiTestCase

from .models import Post


# Keeps the files in memory, so the tests never touch the real media folder.
@override_settings(STORAGES={
    'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'},
    'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
})
class PhotoTests(ApiTestCase):
    def setUp(self):
        self.user = self.person('mia')
        self.client = self.logged_in(self.user)
        self.photo = default_storage.save('photo.png', ContentFile(b'x'))

    def delete(self, post):
        self.assertEqual(self.client.delete(f'/api/posts/{post.pk}').status_code, 204)

    def test_photo_goes_with_the_last_post_that_uses_it(self):
        first, last = [
            Post.objects.create(author=self.user, text='x', photo=self.photo) for _ in range(2)]
        self.delete(first)
        self.assertTrue(default_storage.exists(self.photo))
        self.delete(last)
        self.assertFalse(default_storage.exists(self.photo))

    def test_photo_stays_while_the_profile_uses_it(self):
        self.user.profile.photo = self.photo
        self.user.profile.save()
        self.delete(Post.objects.create(author=self.user, text='x', photo=self.photo))
        self.assertTrue(default_storage.exists(self.photo))

        # The file is deleted after the change is saved, which a test has to ask for.
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.patch('/api/me', {'photo': ''}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(default_storage.exists(self.photo))
