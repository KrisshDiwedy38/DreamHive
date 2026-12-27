"""One shape for every error the API returns.

Problems with a field:  {"field": ["message"]}
Everything else:        {"detail": "message"}
"""

import math

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from rest_framework import exceptions, status
from rest_framework.views import exception_handler as drf_exception_handler
from rest_framework_simplejwt.exceptions import InvalidToken

NOT_FOUND = "We couldn't find that."


class Conflict(exceptions.APIException):
    """409. Extra values are sent along with the message, as the journal does."""

    status_code = status.HTTP_409_CONFLICT

    def __init__(self, message, **extra):
        super().__init__(message)
        self.extra = extra


def field_error(field, message):
    return exceptions.ValidationError({field: [message]})


@csrf_exempt  # So a write to a wrong address gets this answer, and not a CSRF page.
def api_not_found(request):
    return JsonResponse({'detail': NOT_FOUND}, status=404)


def exception_handler(exc, context):
    response = drf_exception_handler(exc, context)
    if response is None:
        return None  # Not an API error, so Django handles it as a real 500.

    if isinstance(exc, exceptions.ValidationError):
        response.data = _clean_validation_errors(response.data)
    elif isinstance(exc, exceptions.Throttled):
        response.data = {'detail': _wait_message(exc.wait)}
    elif isinstance(exc, (InvalidToken, exceptions.AuthenticationFailed, exceptions.NotAuthenticated)):
        response.data = {'detail': 'Please log in again.' if context['request'].COOKIES else 'Please log in.'}
    elif isinstance(exc, Conflict):
        response.data = {'detail': str(exc.detail), **exc.extra}
    elif response.status_code == status.HTTP_404_NOT_FOUND:
        response.data = {'detail': NOT_FOUND}
    return response


def _clean_validation_errors(data):
    if isinstance(data, list):
        return {'detail': _messages(data)[0]}
    if 'non_field_errors' in data:
        return {'detail': _messages(data['non_field_errors'])[0]}
    if isinstance(data.get('detail'), (str, list)):
        return {'detail': _messages(data['detail'])[0]}
    return {field: _messages(errors) for field, errors in data.items()}


def _messages(errors):
    """Flatten nested errors (a list of milestones, say) into a plain list of messages."""
    if isinstance(errors, dict):
        errors = errors.values()
    elif not isinstance(errors, list):
        return [str(errors)]
    return list(dict.fromkeys(message for error in errors for message in _messages(error)))


def _wait_message(seconds):
    if not seconds or seconds < 60:
        return 'Too many tries. Wait a minute and try again.'
    minutes = math.ceil(seconds / 60)
    return f'Too many tries. Try again in {minutes} minutes.'
