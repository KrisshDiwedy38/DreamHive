"""Dates in a person's own time zone. The server always works these out."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone
from rest_framework import serializers


def zone_of(user):
    return ZoneInfo(user.time_zone)


def today_for(user):
    return timezone.now().astimezone(zone_of(user)).date()


def start_of_day(user, day):
    """The exact moment a day begins for this person."""
    return datetime.combine(day, time.min, tzinfo=zone_of(user))


def local_date(user, moment):
    return moment.astimezone(zone_of(user)).date()


def week_start(day):
    """The Monday of that week."""
    return day - timedelta(days=day.weekday())


def sensible_date(value):
    """A validator for dates and times people send us.

    Python only knows the years 1 to 9999, so moving a date near either end to another time
    zone, or one day further, would crash.
    """
    if not 1900 <= value.year <= 2200:
        raise serializers.ValidationError('Pick a date between 1900 and 2200.')


class DateConverter:
    """Lets a URL hold a date: `journal/<date:day>`. Anything else is a 404."""

    regex = r'(?:19|20|21)\d{2}-\d{2}-\d{2}'

    def to_python(self, value):
        return date.fromisoformat(value)  # A ValueError here means "no match" to Django.

    def to_url(self, value):
        return value.isoformat()
