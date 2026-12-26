"""Going from level N to N+1 costs 100 + 200 * N, and everyone starts at level 1.

Adding those costs up gives a short formula: reaching level N takes 100 * (N * N - 1).
So level 2 needs 300, level 3 needs 800, and level 7 to 8 costs 1,500.
"""

from math import isqrt


def xp_to_reach(level):
    return 100 * (level * level - 1)


def level_for(xp_total):
    return isqrt(xp_total // 100 + 1)  # The formula above, solved for the level.


def level_details(xp_total):
    level = level_for(xp_total)
    return {
        'level': level,
        'xp_total': xp_total,
        'xp_in_level': xp_total - xp_to_reach(level),
        'xp_for_next_level': xp_to_reach(level + 1) - xp_to_reach(level),
    }
