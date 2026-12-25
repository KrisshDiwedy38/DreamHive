from django.conf import settings
from django.db import models
from django.db.models import Q


class Board(models.Model):
    """Always private to its owner."""

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='boards')
    title = models.CharField(max_length=120)
    goal = models.ForeignKey(
        'goals.Goal', on_delete=models.SET_NULL, null=True, blank=True, related_name='boards')

    def __str__(self):
        return self.title


class BoardColumn(models.Model):
    board = models.ForeignKey(Board, on_delete=models.CASCADE, related_name='columns')
    title = models.CharField(max_length=120)
    position = models.PositiveIntegerField(default=0)
    is_done = models.BooleanField(default=False)

    class Meta:
        ordering = ['position', 'id']
        constraints = [
            models.UniqueConstraint(
                fields=['board'], condition=Q(is_done=True), name='one_done_column_per_board'),
        ]

    def __str__(self):
        return self.title


class Card(models.Model):
    column = models.ForeignKey(BoardColumn, on_delete=models.CASCADE, related_name='cards')
    title = models.CharField(max_length=120)
    notes = models.CharField(max_length=5000, blank=True)
    position = models.PositiveIntegerField(default=0)
    due_date = models.DateField(null=True, blank=True)
    done_at = models.DateTimeField(null=True, blank=True)  # Set while it's in the done column.

    class Meta:
        ordering = ['position', 'id']

    def __str__(self):
        return self.title
