from django.conf import settings
from django.db import models


class XpEvent(models.Model):
    """One reward. The unique key is what makes every source pay only once, ever."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='xp_events')
    source_key = models.CharField(max_length=80)  # 'habit:12:2026-12-25', 'todo:7', ...
    amount = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['user', 'source_key'], name='xp_paid_once'),
        ]
