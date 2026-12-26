from datetime import timedelta

from django.db.models import F, Q
from django.utils import timezone

from boards.models import Card
from common.dates import local_date, start_of_day, today_for
from common.visibility import SimpleVisibility, is_public
from goals.models import Milestone


def event_days(event, user):
    """The first and last day an event covers, in this person's time zone."""
    if event.all_day:
        return event.start_date, event.end_date
    first = local_date(user, event.start_at)
    last = local_date(user, event.end_at)
    ends_at_midnight = event.end_at == start_of_day(user, last)
    if ends_at_midnight and last > first:
        last -= timedelta(days=1)  # 22:00 to 00:00 belongs to one day, not two.
    return first, last


def event_order(event, user):
    """By day, all-day events first, then by time."""
    first, _ = event_days(event, user)
    return first, not event.all_day, event.start_at or timezone.now(), event.id


def events_between(user, first, last):
    """This person's events that touch any day from first to last."""
    start = start_of_day(user, first)
    end = start_of_day(user, last + timedelta(days=1))
    is_a_moment = Q(start_at=F('end_at'), start_at__gte=start)
    events = user.events.filter(
        Q(start_at__lt=end) & (Q(end_at__gt=start) | is_a_moment)
        | Q(start_date__lte=last, end_date__gte=first)
    ).select_related('goal')
    return sorted(events, key=lambda event: event_order(event, user))


def due_between(user, first, last):
    """Open milestones, to-dos and cards with a due date in the range. Read live."""
    in_range = {'due_date__range': (first, last), 'done_at': None}
    due = [
        *({'kind': 'milestone', 'id': m.id, 'title': m.title, 'date': m.due_date,
           'goal': m.goal_id, 'board': None}
          for m in Milestone.objects.filter(goal__owner=user, **in_range)),
        *({'kind': 'todo', 'id': t.id, 'title': t.title, 'date': t.due_date,
           'goal': t.goal_id, 'board': None}
          for t in user.todos.filter(**in_range)),
        *({'kind': 'card', 'id': c.id, 'title': c.title, 'date': c.due_date,
           'goal': c.column.board.goal_id, 'board': c.column.board_id}
          for c in Card.objects.filter(column__board__owner=user, **in_range)
          .select_related('column__board')),
    ]
    return sorted(due, key=lambda item: (item['date'], item['kind'], item['id']))


def next_public_events(person, limit=5):
    """For someone's profile. Nothing at all while their calendar is private."""
    if person.privacy.calendar != SimpleVisibility.PUBLIC:
        return []
    events = person.events.filter(is_public('calendar'))
    timed = events.filter(end_at__gte=timezone.now()).order_by('start_at')[:limit]
    all_day = events.filter(end_date__gte=today_for(person)).order_by('start_date')[:limit]
    return sorted([*timed, *all_day], key=lambda event: event_order(event, person))[:limit]
