from django.db import transaction

from accounts.models import Profile

from .levels import level_for
from .models import XpEvent

HABIT_XP = 10
TODO_XP = 5
MILESTONE_XP = 50
GOAL_XP = 200


@transaction.atomic
def award_xp(user, rewards):
    """Pay each (source_key, amount) that wasn't paid before.

    Returns what the app needs to celebrate: XP earned now, the level, and if it went up.
    """
    profile = Profile.objects.select_for_update().get(user=user)
    before = profile.xp_total

    for source_key, amount in rewards:
        _, is_new = XpEvent.objects.get_or_create(
            user=user, source_key=source_key, defaults={'amount': amount})
        if is_new:
            profile.xp_total += amount

    if profile.xp_total != before:
        profile.save(update_fields=['xp_total'])
    return {
        'xp_earned': profile.xp_total - before,
        'level': level_for(profile.xp_total),
        'level_up': level_for(profile.xp_total) > level_for(before),
    }
