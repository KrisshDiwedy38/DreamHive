from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from boards.models import Card
from common.dates import local_date, start_of_day, today_for, week_start
from common.visibility import SimpleVisibility
from progress.services import GOAL_XP, MILESTONE_XP, TODO_XP, award_xp
from social.notify import notify_milestone

from .models import Goal, Milestone

ACTIVITY_WEEKS = 8


@transaction.atomic
def set_milestone_done(milestone, done):
    """Tick or untick a milestone. The goal finishes or opens again along with it."""
    goal = Goal.objects.select_for_update().get(pk=milestone.goal_id)
    milestone.refresh_from_db()  # It may have changed while we waited for the lock.
    if (milestone.done_at is not None) != done:
        milestone.done_at = timezone.now() if done else None
        milestone.save(update_fields=['done_at'])

    rewards = []
    if done:
        rewards.append((f'milestone:{milestone.id}', MILESTONE_XP))
        notify_milestone(goal.owner, milestone)
    return _finish_or_reopen(goal, rewards)


@transaction.atomic
def update_goal_progress(goal):
    """Call this after adding or deleting a milestone."""
    return _finish_or_reopen(Goal.objects.select_for_update().get(pk=goal.pk), [])


@transaction.atomic
def set_goal_done(goal, done):
    """Only for goals without milestones. The others follow their milestones."""
    return _set_completed(Goal.objects.select_for_update().get(pk=goal.pk), done, [])


def _finish_or_reopen(goal, rewards):
    milestones = Milestone.objects.filter(goal=goal)
    if not milestones.exists():
        return _set_completed(goal, goal.completed_at is not None, rewards)
    return _set_completed(goal, not milestones.filter(done_at=None).exists(), rewards)


def _set_completed(goal, done, rewards):
    goal_finished = done and goal.completed_at is None
    if done != (goal.completed_at is not None):
        goal.completed_at = timezone.now() if done else None
        goal.save(update_fields=['completed_at'])
    if done:
        rewards = [*rewards, (f'goal:{goal.id}', GOAL_XP)]
    return {**award_xp(goal.owner, rewards), 'goal_finished': goal_finished}


@transaction.atomic
def set_todo_done(todo, done):
    if (todo.done_at is not None) != done:
        todo.done_at = timezone.now() if done else None
        todo.save(update_fields=['done_at'])
    return award_xp(todo.owner, [(f'todo:{todo.id}', TODO_XP)] if done else [])


def current_todos(user):
    """Open to-dos, plus the ones finished today."""
    midnight = start_of_day(user, today_for(user))
    return user.todos.filter(Q(done_at=None) | Q(done_at__gte=midnight)).select_related('goal')


def todo_section(todo, today):
    if todo.done_at is not None:
        return 'done'
    if todo.due_date is None:
        return 'no_date'
    return 'today' if todo.due_date <= today else 'coming_up'  # Overdue counts as today.


def goal_activity(goal, viewer):
    """Finished to-dos and cards for each of the last 8 weeks, in the owner's time zone.

    Other people only get what they could see anyway: to-dos if those are public, and never
    cards, because boards are always private.
    """
    is_owner = goal.owner_id == viewer.pk
    moments = []
    if is_owner or goal.owner.privacy.todos == SimpleVisibility.PUBLIC:
        moments += goal.todos.exclude(done_at=None).values_list('done_at', flat=True)
    if is_owner:
        moments += Card.objects.filter(column__board__goal=goal).exclude(
            done_at=None).values_list('done_at', flat=True)
    this_week = week_start(today_for(goal.owner))
    weeks = [this_week - timedelta(weeks=back) for back in reversed(range(ACTIVITY_WEEKS))]
    counts = dict.fromkeys(weeks, 0)
    for moment in moments:
        week = week_start(local_date(goal.owner, moment))
        if week in counts:
            counts[week] += 1
    return {
        'weeks': [{'week': week, 'count': count} for week, count in counts.items()],
        'total': len(moments),
    }
