"""Photo uploads.

The app asks for a link, sends the file to it, then saves the key on a post or profile.
Files go through Django's `default_storage`, so moving to Supabase Storage or another
provider means changing the storage in settings and `create_upload` here, not the endpoints.
"""

import uuid
from io import BytesIO

from django.core import signing
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from PIL import Image, ImageOps

MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 40_000_000  # A tiny file can unpack into a huge image, so limit that too.
MAX_SIDE = 2000
FORMATS = ('JPEG', 'PNG', 'WEBP')
LINK_MAX_AGE = 10 * 60
_SALT = 'photo-upload'


class BadPhoto(Exception):
    """The message is shown to the person."""


def create_upload(user):
    """A new key, and a signed token that lets this person send the file for it."""
    key = f'{user.pk}/{uuid.uuid4().hex}.webp'
    token = signing.dumps({'user': user.pk, 'key': key}, salt=_SALT)
    return {'key': key, 'url': f'/api/uploads/{token}', 'method': 'PUT', 'expires_in': LINK_MAX_AGE}


def key_from_token(user, token):
    """The key inside a token, or None if it's fake, too old or someone else's."""
    try:
        data = signing.loads(token, salt=_SALT, max_age=LINK_MAX_AGE)
    except signing.BadSignature:  # Expired tokens raise a subclass of this.
        return None
    return data['key'] if data['user'] == user.pk else None


def save_photo(key, content):
    clean = _clean_photo(content)
    if default_storage.exists(key):
        default_storage.delete(key)  # The same link used twice, after a dropped connection.
    default_storage.save(key, ContentFile(clean))


def valid_photo_key(user, key):
    folder, _, name = key.partition('/')
    is_own_key = folder == str(user.pk) and name.endswith('.webp') and name[:-5].isalnum()
    return is_own_key and default_storage.exists(key)


def photo_url(key):
    return default_storage.url(key) if key else None


def delete_photos_of(user_id):
    folder = str(user_id)
    if default_storage.exists(folder):
        for name in default_storage.listdir(folder)[1]:
            default_storage.delete(f'{folder}/{name}')
        default_storage.delete(folder)


def _clean_photo(content):
    """Check that the file really is a photo, and copy only its pixels.

    Copying the pixels onto a new image leaves the location and all other metadata behind.
    """
    try:
        with Image.open(BytesIO(content), formats=FORMATS) as photo:
            if photo.width * photo.height > MAX_PIXELS:
                raise BadPhoto('That photo has too many pixels. Try a smaller one.')
            photo = ImageOps.exif_transpose(photo)  # Turn it the right way up first.
            has_transparency = photo.mode in ('RGBA', 'LA', 'PA') or 'transparency' in photo.info
            photo = photo.convert('RGBA' if has_transparency else 'RGB')
    except BadPhoto:
        raise
    except Exception as error:  # Pillow raises many kinds of errors for broken files.
        raise BadPhoto('Use a JPG, PNG or WebP photo.') from error

    photo.thumbnail((MAX_SIDE, MAX_SIDE))
    clean = Image.new(photo.mode, photo.size)
    clean.paste(photo)
    output = BytesIO()
    clean.save(output, 'WEBP', quality=85)
    return output.getvalue()
