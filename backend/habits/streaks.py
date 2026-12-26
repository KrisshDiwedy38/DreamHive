"""Streaks and honeycomb levels. Plain functions on dates, with no database in here."""

from collections import defaultdict
from datetime import timedelta

from common.dates import week_start


def streak_start(done_days, today):
    """The first day of the current streak, or None.

    If today has nothing yet, count from yesterday, so a streak stands until midnight.
    """
    day = today if today in done_days else today - timedelta(days=1)
    if day not in done_days:
        return None
    while day - timedelta(days=1) in done_days:
        day -= timedelta(days=1)
    return day


def streak_length(done_days, today):
    start = streak_start(done_days, today)
    if start is None:
        return 0
    last = today if today in done_days else today - timedelta(days=1)
    return (last - start).days + 1


def habit_streak(times_per_week, done_days, today):
    """Daily habits count days in a row. The others count this week, starting Monday."""
    if times_per_week == 7:
        return {'type': 'days', 'count': streak_length(done_days, today)}
    monday = week_start(today)
    return {'type': 'week', 'count': sum(monday <= day <= today for day in done_days)}


def honeycomb_level(done, total):
    """0: none done. 1: up to half. 2: more than half. 3: all of them."""
    if done == 0:
        return 0
    if done == total:
        return 3
    return 2 if done * 2 > total else 1


def honeycomb(habits, days_by_habit, first, last):
    """One entry per day. `days_by_habit` maps a habit's id to the set of days it was done."""
    done_by_day = defaultdict(set)
    for habit in habits:
        for day in days_by_habit[habit.id]:
            done_by_day[day].add(habit.id)

    cells = []
    for offset in range((last - first).days + 1):
        day = first + timedelta(days=offset)
        done = done_by_day[day]
        # A day's habits: the ones that existed then, plus any that were done anyway.
        planned = {
            habit.id for habit in habits
            if habit.created_on <= day and (habit.archived_on is None or day <= habit.archived_on)
        }
        total = len(planned | done)
        cells.append({
            'date': day,
            'level': honeycomb_level(len(done), total),
            'done': len(done),
            'total': total,
        })
    return cells
