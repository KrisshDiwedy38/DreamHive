from django.db import transaction
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.settings import api_settings as jwt_settings
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.utils import get_md5_hash_password

from common.uploads import delete_photos_of
from social.services import remove_social_traces

from .models import User


@transaction.atomic
def use_refresh_token(raw_token):
    """Use up a refresh token and return its owner. Raises TokenError if it's no good.

    We do this by hand and not with Simple JWT's own serializer, because that one crashes
    when the account is gone, and lets two requests at the same moment use one token.
    """
    token = RefreshToken(raw_token)  # Checks the signature, the date and the block list.
    user = User.objects.filter(pk=token['user_id'], is_active=True).first()
    if user is None:
        raise TokenError('No such account')
    if token.get(jwt_settings.REVOKE_TOKEN_CLAIM) != get_md5_hash_password(user.password):
        raise TokenError('The password changed after this token was made')

    _, is_first_use = token.blacklist()
    if not is_first_use:
        raise TokenError('Already used')
    return user


def delete_account(user):
    user_id = user.pk
    with transaction.atomic():
        # Counts and shared notifications on other people's posts have to be put right.
        fix_counts = remove_social_traces(user)
        # Simple JWT would keep these rows with an empty user.
        OutstandingToken.objects.filter(user=user).delete()
        user.delete()  # Everything else belongs to the user and goes with it.
        fix_counts()
    delete_photos_of(user_id)
