from django.conf import settings
from django.db import models


class JournalEntry(models.Model):
    """Always private: no visibility field, and never registered in the admin."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='journal_entries')
    date = models.DateField()
    text = models.TextField(blank=True)
    version = models.PositiveIntegerField(default=1)  # Goes up by one with every save.

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['owner', 'date'], name='one_entry_per_day'),
        ]

    def __str__(self):
        return f'Entry {self.pk}'  # Never the text, because this can end up in a log.
