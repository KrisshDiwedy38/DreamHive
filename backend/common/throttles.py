"""Rate limits. The numbers are in settings, under DEFAULT_THROTTLE_RATES."""

import hashlib
from ipaddress import IPv6Address, ip_address, ip_network

from django.db import connection, transaction
from rest_framework.permissions import SAFE_METHODS
from rest_framework.throttling import SimpleRateThrottle


class _Throttle(SimpleRateThrottle):
    """DRF reads the past tries, then saves them with the new one added. Two requests at the
    same moment could both read before either saves, and slip past the limit. So everyone
    with the same key takes turns here.
    """

    def allow_request(self, request, view):
        key = self.get_cache_key(request, view)
        if key is None:
            return True
        with transaction.atomic():  # On SQLite this alone makes them take turns.
            if connection.vendor == 'postgresql':
                with connection.cursor() as cursor:  # Let go when the transaction ends.
                    cursor.execute('SELECT pg_advisory_xact_lock(hashtext(%s))', [key])
            return super().allow_request(request, view)

    def get_ident(self, request):
        """The IP address. One IPv6 connection owns a whole /64 block, so count that as one."""
        ident = super().get_ident(request)
        try:
            address = ip_address(ident)
        except ValueError:
            return ident
        if isinstance(address, IPv6Address) and address.ipv4_mapped is None:
            return str(ip_network((address, 64), strict=False))
        return ident


class _IpThrottle(_Throttle):
    def get_cache_key(self, request, view):
        return self.cache_format % {'scope': self.scope, 'ident': self.get_ident(request)}


class _EmailThrottle(_Throttle):
    """Counts tries for one email address, whoever makes them."""

    def get_cache_key(self, request, view):
        email = request.data.get('email') if isinstance(request.data, dict) else None
        if not isinstance(email, str) or not email.strip():
            return None  # Nothing to count. The view will refuse it anyway.
        ident = hashlib.sha256(email.strip().lower().encode()).hexdigest()
        return self.cache_format % {'scope': self.scope, 'ident': ident}


class _EmailIpThrottle(_EmailThrottle):
    """Counts tries for one email address from one IP address.

    This is the strict one. The limit per email alone is higher, so a stranger's wrong tries
    don't lock the owner out.
    """

    def get_cache_key(self, request, view):
        key = super().get_cache_key(request, view)
        return key and f'{key}_{self.get_ident(request)}'


class _UserThrottle(_Throttle):
    def get_cache_key(self, request, view):
        if not request.user.is_authenticated:
            return None
        return self.cache_format % {'scope': self.scope, 'ident': request.user.pk}


class SignupThrottle(_IpThrottle):
    scope = 'signup'


class LoginIpThrottle(_IpThrottle):
    scope = 'login_ip'


class LoginEmailIpThrottle(_EmailIpThrottle):
    scope = 'login_email_ip'


class LoginEmailThrottle(_EmailThrottle):
    scope = 'login_email'


class ResetIpThrottle(_IpThrottle):
    scope = 'reset_ip'


class ResetEmailIpThrottle(_EmailIpThrottle):
    scope = 'reset_email_ip'


class ResetEmailThrottle(_EmailThrottle):
    scope = 'reset_email'


class UsernameCheckThrottle(_IpThrottle):
    scope = 'username_check'


class WaitlistThrottle(_IpThrottle):
    scope = 'waitlist'


class CurrentPasswordThrottle(_UserThrottle):
    scope = 'current_password'


class SendEmailThrottle(_UserThrottle):
    scope = 'send_email'


class PostThrottle(_UserThrottle):
    scope = 'posts'


class CommentThrottle(_UserThrottle):
    scope = 'comments'


class UploadLinkThrottle(_UserThrottle):
    scope = 'upload_links'


class UploadThrottle(_UserThrottle):
    scope = 'uploads'


class ReactionThrottle(_UserThrottle):
    """Follows and likes, and taking them back."""

    scope = 'reactions'


class SearchThrottle(_UserThrottle):
    scope = 'search'


class WriteThrottle(_UserThrottle):
    """For every view that doesn't pick its own limit. Reading is free."""

    scope = 'writes'

    def get_cache_key(self, request, view):
        if request.method in SAFE_METHODS:
            return None
        return super().get_cache_key(request, view)
