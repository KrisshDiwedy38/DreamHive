from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from common.visibility import Visibility


class Habit(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='habits')
    name = models.CharField(max_length=120)
    times_per_week = models.PositiveSmallIntegerField(
        default=7, validators=[MinValueValidator(1), MaxValueValidator(7)])
    visibility = models.CharField(
        max_length=7, choices=Visibility.choices, default=Visibility.FOLLOW)
    position = models.PositiveIntegerField(default=0)
    # Both are dates in the owner's time zone.
    created_on = models.DateField()
    archived_on = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ['position', 'id']

    def __str__(self):
        return self.name


class HabitLog(models.Model):
    """A row means the habit was done that day. Unticking deletes the row."""

    habit = models.ForeignKey(Habit, on_delete=models.CASCADE, related_name='logs')
    date = models.DateField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['habit', 'date'], name='one_log_per_habit_per_day'),
        ]
