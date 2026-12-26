from collections import defaultdict
from datetime import timedelta

from django.db import transaction

from common.dates import today_for, week_start
from progress.services import HABIT_XP, award_xp
from social.notify import notify_streak

from .models import HabitLog
from .streaks import honeycomb, streak_length, streak_start

HONEYCOMB_WEEKS = 20
STREAK_MOMENTS = (3, 7, 10, 30, 50)  # Then every 100 days.


class HabitHistory:
    """Some habits with every day they were done, loaded with two queries.

    ponytail: loads a person's whole history, because a streak has no upper limit. That's a
    few thousand dates a year at most. Store streaks if it ever gets slow.
    """

    def __init__(self, habits, today):
        self.habits = list(habits)
        self.today = today
        self.days_by_habit = defaultdict(set)
        logs = HabitLog.objects.filter(habit__in=[habit.id for habit in self.habits])
        for habit_id, day in logs.values_list('habit_id', 'date'):
            self.days_by_habit[habit_id].add(day)
        self.done_days = set().union(*self.days_by_habit.values())

    @property
    def streak(self):
        return streak_length(self.done_days, self.today)

    def cells(self, first=None, last=None):
        return honeycomb(
            self.habits, self.days_by_habit,
            first or first_honeycomb_day(self.today), last or self.today)


def first_honeycomb_day(today):
    """The Monday 20 weeks back, counting this week as one of them."""
    return week_start(today) - timedelta(weeks=HONEYCOMB_WEEKS - 1)


def history_of(user):
    return HabitHistory(user.habits.all(), today_for(user))


@transaction.atomic
def mark_habit(habit, day, done):
    """Tick or untick one day. Doing it twice changes nothing."""
    user = habit.owner
    if not done:
        HabitLog.objects.filter(habit=habit, date=day).delete()
        return award_xp(user, [])  # XP is never taken back.

    HabitLog.objects.get_or_create(habit=habit, date=day)
    # The key has the date and not the log's id: unticking deletes the log, so with an id
    # the next tick would pay again.
    reward = award_xp(user, [(f'habit:{habit.id}:{day}', HABIT_XP)])
    _notify_if_streak_moment(user)
    return reward


def _notify_if_streak_moment(user):
    done_days = set(
        HabitLog.objects.filter(habit__owner=user).values_list('date', flat=True).distinct())
    today = today_for(user)
    length = streak_length(done_days, today)
    moment = length // 100 * 100 or max((m for m in STREAK_MOMENTS if m <= length), default=0)
    if moment:
        notify_streak(user, moment, streak_start(done_days, today))
