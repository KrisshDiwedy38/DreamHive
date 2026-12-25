import re
from zoneinfo import available_timezones

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import User

# Profiles live at /{username}, so these would clash with a page.
RESERVED_USERNAMES = {
    'admin', 'api', 'landing', 'static', 'media', 'assets', 'login', 'logout', 'signup',
    'reset', 'verify-email', 'onboarding', 'dashboard', 'feed', 'explore', 'search',
    'notifications', 'goals', 'boards', 'todo', 'calendar', 'habits', 'journal', 'settings',
    'you', 'post', 'about', 'help', 'terms', 'privacy', 'support', 'dreamhive', 'bob',
}


def username_problem(username):
    """Why this username can't be used, or None if it can."""
    if not re.fullmatch(r'[A-Za-z0-9_]{3,20}', username):
        return 'Use 3 to 20 letters, numbers or underscores.'
    if username.lower() in RESERVED_USERNAMES:
        return "That username isn't available. Try another one."
    if User.objects.filter(username=username.lower()).exists():
        return 'That username is taken. Try another one.'
    return None


def check_time_zone(name):
    if name not in available_timezones():
        raise serializers.ValidationError("We don't know that time zone. Pick one from the list.")
    return name


def check_password_strength(password, user):
    """Raises a field error with everything that's wrong with the password."""
    try:
        validate_password(password, user)
    except DjangoValidationError as error:
        raise serializers.ValidationError({'password': error.messages})
