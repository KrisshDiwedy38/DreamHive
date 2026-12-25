from datetime import timedelta

from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand
from django.utils import timezone

from accounts.models import Profile
from social.models import Post


class Command(BaseCommand):
    help = "Deletes photos older than a day that aren't on any post or profile."

    def handle(self, **options):
        used = {
            *Post.objects.exclude(photo='').values_list('photo', flat=True),
            *Profile.objects.exclude(photo='').values_list('photo', flat=True),
        }
        a_day_ago = timezone.now() - timedelta(days=1)
        deleted = 0
        folders = default_storage.listdir('')[0] if default_storage.exists('') else []
        for folder in folders:
            for name in default_storage.listdir(folder)[1]:
                key = f'{folder}/{name}'
                if key not in used and default_storage.get_modified_time(key) < a_day_ago:
                    default_storage.delete(key)
                    deleted += 1
        self.stdout.write(f'Deleted {deleted} unused photos.')
