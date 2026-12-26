from django.conf import settings
from django.db import models
from django.db.models import F, Q

from common.visibility import Visibility


class Event(models.Model):
    """Timed events use start_at and end_at, which are exact moments.

    All-day events use the two dates, which have no time zone, so they stay on their day
    when the person travels.
    """

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='events')
    title = models.CharField(max_length=120)
    all_day = models.BooleanField(default=False)
    start_at = models.DateTimeField(null=True, blank=True)
    end_at = models.DateTimeField(null=True, blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    goal = models.ForeignKey(
        'goals.Goal', on_delete=models.SET_NULL, null=True, blank=True, related_name='events')
    visibility = models.CharField(
        max_length=7, choices=Visibility.choices, default=Visibility.FOLLOW)

    class Meta:
        constraints = [
            models.CheckConstraint(
                name='event_times_or_dates',
                condition=Q(all_day=False, start_at__isnull=False, end_at__gte=F('start_at'),
                            start_date__isnull=True, end_date__isnull=True)
                | Q(all_day=True, start_date__isnull=False, end_date__gte=F('start_date'),
                    start_at__isnull=True, end_at__isnull=True)),
        ]

    def __str__(self):
        return self.title
