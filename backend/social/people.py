"""Finding people, and the small card that stands for a person everywhere."""

from collections import defaultdict
from datetime import timedelta

from django.db.models import Case, CharField, Count, Exists, F, OuterRef, Q, Value, When
from django.db.models.functions import Concat

from accounts.models import User
from common.dates import today_for
from common.uploads import photo_url
from common.visibility import is_public
from habits.models import Habit
from habits.services import HabitHistory
from habits.streaks import honeycomb

from .models import Follow

STRIP_DAYS = 7


def person_data(user):
    """Needs `profile` loaded with select_related when there's more than one person."""
    return {
        'username': user.username,
        'display_name': user.profile.display_name,
        'photo': photo_url(user.profile.photo),
    }


def person_card(user):
    """For lists of people. Comes from people_for(), which adds is_following."""
    return {**person_data(user), 'bio': user.profile.bio, 'is_following': user.is_following}


def people_for(viewer):
    """Everyone, and whether the viewer follows them."""
    is_following = Exists(Follow.objects.filter(follower=viewer.pk, following=OuterRef('pk')))
    return User.objects.filter(is_active=True).select_related('profile').annotate(
        is_following=is_following)


def suggested_people(viewer, limit):
    """People followed by those you follow come first, then the most followed."""
    followed = Follow.objects.filter(follower=viewer).values('following')
    return people_for(viewer).exclude(pk=viewer.pk).exclude(pk__in=followed).annotate(
        shared=Count('follower_links', filter=Q(follower_links__follower__in=followed)),
        followers=Count('follower_links'),
    ).order_by('-shared', '-followers', 'id')[:limit]


def search_people(viewer, text):
    """The exact username first, then names that start with the text, then the rest.

    That order is squeezed into one text column ('0ann', '1anna', '2joann'), because a page
    cursor can only remember one column.
    """
    return people_for(viewer).filter(
        Q(username__icontains=text)
        | Q(profile__display_name__icontains=text)
        | Q(profile__bio__icontains=text)
    ).annotate(
        sort_key=Concat(
            Case(
                When(username__iexact=text, then=Value('0')),
                When(Q(username__istartswith=text) | Q(profile__display_name__istartswith=text),
                     then=Value('1')),
                default=Value('2'),
            ),
            F('username'),
            output_field=CharField(),
        ),
    )


def week_strips(people):
    """The last 7 days from public habits, for many people with two queries."""
    habits_by_person = defaultdict(list)
    habits = Habit.objects.filter(is_public('habits'), owner__in=[p.pk for p in people])
    history = HabitHistory(habits, today=None)
    for habit in history.habits:
        habits_by_person[habit.owner_id].append(habit)

    strips = {}
    for person in people:
        today = today_for(person)
        strips[person.pk] = honeycomb(
            habits_by_person[person.pk], history.days_by_habit,
            today - timedelta(days=STRIP_DAYS - 1), today)
    return strips
