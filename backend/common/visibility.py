"""Who can see what. Every endpoint uses these two functions, and nothing else decides.

Goals, habits and events each have their own `visibility`. `follow` means "use my setting
for this section", which lives in PrivacySettings. The answer is worked out inside the
database query, so a private row never leaves the database for the wrong person.
"""

from django.db import models
from django.db.models import Q


class Visibility(models.TextChoices):
    """For one goal, habit or event."""

    FOLLOW = 'follow', 'Use my setting'
    PUBLIC = 'public', 'Public'
    ONLY_ME = 'only_me', 'Only you'


class SimpleVisibility(models.TextChoices):
    """For a whole section, and for posts."""

    PUBLIC = 'public', 'Public'
    ONLY_ME = 'only_me', 'Only you'


def is_public(section, prefix=''):
    """A filter for rows anyone can see.

    section: the PrivacySettings field: 'goals', 'habits' or 'calendar'.
    prefix:  the path to the row, when filtering from another table ('milestone__goal__').
    """
    return Q(**{f'{prefix}visibility': Visibility.PUBLIC}) | Q(**{
        f'{prefix}visibility': Visibility.FOLLOW,
        f'{prefix}owner__privacy__{section}': SimpleVisibility.PUBLIC,
    })


def visible_to(viewer, section, prefix=''):
    """The same, plus the viewer's own rows. The viewer can be a visitor."""
    if viewer.is_authenticated:
        return is_public(section, prefix) | Q(**{f'{prefix}owner': viewer})
    return is_public(section, prefix)
