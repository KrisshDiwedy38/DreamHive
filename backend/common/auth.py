"""Login sessions: two JWTs kept in cookies that JavaScript can't read.

- `access` lasts 15 minutes and goes along with every /api request.
- `refresh` lasts 14 days, only goes to /api/auth, and is swapped for a new pair there.
"""

from django.conf import settings
from django.middleware.csrf import CsrfViewMiddleware
from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.settings import api_settings as jwt_settings
from rest_framework_simplejwt.tokens import RefreshToken

ACCESS_COOKIE = 'access'
ACCESS_PATH = '/api'
REFRESH_COOKIE = 'refresh'
REFRESH_PATH = '/api/auth'


class _CsrfCheck(CsrfViewMiddleware):
    def _reject(self, request, reason):
        return reason  # The reason as text, instead of a ready-made HTML page.


def enforce_csrf(request):
    """Refuse a write that doesn't carry the CSRF header.

    DRF switches Django's own check off for its views, so we run it here, the same way
    DRF's SessionAuthentication does. Reads (GET, HEAD, OPTIONS) always pass.
    """
    check = _CsrfCheck(lambda _request: None)
    check.process_request(request)
    if check.process_view(request, None, (), {}):
        raise PermissionDenied('Your session check failed. Refresh the page and try again.')


class CookieJWTAuthentication(JWTAuthentication):
    """Simple JWT's own checks, but the token comes from a cookie, not a header."""

    def authenticate(self, request):
        raw_token = request.COOKIES.get(ACCESS_COOKIE)
        if raw_token is None:
            return None  # A visitor. The view's permissions decide what they can open.

        token = self.get_validated_token(raw_token)
        user = self.get_user(token)
        enforce_csrf(request)
        return user, token


def start_session(response, user):
    """Put a new pair of tokens on the response."""
    refresh = RefreshToken.for_user(user)
    _set_cookie(response, ACCESS_COOKIE, refresh.access_token, ACCESS_PATH,
                jwt_settings.ACCESS_TOKEN_LIFETIME)
    _set_cookie(response, REFRESH_COOKIE, refresh, REFRESH_PATH,
                jwt_settings.REFRESH_TOKEN_LIFETIME)
    return response


def end_session(response):
    response.delete_cookie(ACCESS_COOKIE, path=ACCESS_PATH, samesite='Lax')
    response.delete_cookie(REFRESH_COOKIE, path=REFRESH_PATH, samesite='Lax')
    return response


def _set_cookie(response, name, token, path, lifetime):
    response.set_cookie(
        name,
        str(token),
        max_age=int(lifetime.total_seconds()),
        path=path,
        httponly=True,
        samesite='Lax',
        secure=not settings.DEBUG,
    )
