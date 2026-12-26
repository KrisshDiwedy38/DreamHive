"""Rate limits. The numbers are in settings, under DEFAULT_THROTTLE_RATES."""

import hashlib

from rest_framework.throttling import SimpleRateThrottle


class _IpThrottle(SimpleRateThrottle):
    def get_cache_key(self, request, view):
        return self.cache_format % {'scope': self.scope, 'ident': self.get_ident(request)}


class _EmailThrottle(SimpleRateThrottle):
    """Counts tries for one email address, whoever makes them."""

    def get_cache_key(self, request, view):
        email = request.data.get('email') if isinstance(request.data, dict) else None
        if not isinstance(email, str) or not email.strip():
            return None  # Nothing to count. The view will refuse it anyway.
        ident = hashlib.sha256(email.strip().lower().encode()).hexdigest()
        return self.cache_format % {'scope': self.scope, 'ident': ident}


class _UserThrottle(SimpleRateThrottle):
    def get_cache_key(self, request, view):
        if not request.user.is_authenticated:
            return None
        return self.cache_format % {'scope': self.scope, 'ident': request.user.pk}


class SignupThrottle(_IpThrottle):
    scope = 'signup'


class LoginIpThrottle(_IpThrottle):
    scope = 'login_ip'


class LoginEmailThrottle(_EmailThrottle):
    scope = 'login_email'


class ResetIpThrottle(_IpThrottle):
    scope = 'reset_ip'


class ResetEmailThrottle(_EmailThrottle):
    scope = 'reset_email'


class UsernameCheckThrottle(_IpThrottle):
    scope = 'username_check'


class SendEmailThrottle(_UserThrottle):
    scope = 'send_email'


class PostThrottle(_UserThrottle):
    scope = 'posts'


class CommentThrottle(_UserThrottle):
    scope = 'comments'
