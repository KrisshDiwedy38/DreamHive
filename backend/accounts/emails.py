"""Emails with links in them. Locally they print in the terminal."""

import logging

from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.core import signing
from django.core.mail import send_mail
from django.utils.crypto import constant_time_compare
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

from .models import User

logger = logging.getLogger(__name__)
_SALT = 'confirm-email'


def send_confirm_link(user, new_email=None):
    """Confirm the address someone signed up with, or a new one they want to switch to.

    The token holds the current address and a fingerprint of the password, so the link
    stops working once either of them changes. Otherwise someone who knew an old password
    could still use their link to take the account.
    """
    address = new_email or user.email
    token = signing.dumps({
        'user': user.pk,
        'from': user.email,
        'to': address,
        'password': user.get_session_auth_hash(),
    }, salt=_SALT)
    _send(
        address,
        'Confirm your email for DreamHive',
        'Open this link to confirm your email. It works for 3 days.\n\n'
        f'{settings.APP_URL}/verify-email?token={token}\n\n'
        "If this wasn't you, you can ignore this email.",
    )


def read_confirm_token(token):
    """The user and the address to confirm, or (None, None) if the link is no good."""
    try:
        data = signing.loads(token, salt=_SALT, max_age=settings.EMAIL_LINK_MAX_AGE)
    except signing.BadSignature:  # Expired tokens raise a subclass of this.
        return None, None
    user = User.objects.filter(pk=data['user'], email=data['from'], is_active=True).first()
    if user is None or not constant_time_compare(
            data.get('password', ''), user.get_session_auth_hash()):
        return None, None
    return user, data['to']


def send_email_changed(user, old_email):
    """Tell the old address, because the owner may not be the one who changed it."""
    _send(
        old_email,
        'Your DreamHive email was changed',
        f'The account @{user.username} now uses a different email, so this address no longer '
        'works for logging in.\n\n'
        'If you made this change, you can ignore this email.',
    )


def send_reset_link(user):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    # Django builds this token from the current password, so it dies once that changes.
    token = default_token_generator.make_token(user)
    _send(
        user.email,
        'Reset your DreamHive password',
        'Open this link to pick a new password. It works once, for 30 minutes.\n\n'
        f'{settings.APP_URL}/reset/{uid}/{token}\n\n'
        "If you didn't ask for this, you can ignore this email.",
    )


def user_from_reset_link(uid, token):
    try:
        user = User.objects.get(pk=force_str(urlsafe_base64_decode(uid)), is_active=True)
    except (User.DoesNotExist, ValueError, OverflowError):
        return None
    return user if default_token_generator.check_token(user, token) else None


def _send(address, subject, message):
    # If the mail provider is down, the person still has an account and can ask again.
    # It also keeps "forgot password" from answering differently for a known email.
    try:
        send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [address])
    except Exception:
        logger.exception('Could not send the email "%s"', subject)
