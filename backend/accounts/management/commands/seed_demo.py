from datetime import datetime, time, timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from accounts.models import User
from boards.services import create_board
from common.dates import today_for, zone_of
from goals.models import Goal, Milestone, Todo
from goals.services import set_milestone_done
from habits.models import Habit, HabitLog
from habits.services import first_honeycomb_day, mark_habit
from journal.models import JournalEntry
from planner.models import Event
from progress.levels import xp_to_reach
from progress.services import award_xp
from social.models import Comment, Post
from social.notify import notify_comment
from social.services import follow, recount, set_like

PASSWORD = 'demo-honeycomb'
PEOPLE = [
    ('krissh_demo', 'Krissh D.', 'Building DreamHive in the evenings.'),
    ('priya', 'Priya N.', 'Designer who ships. Redesigning an app in public.'),
    ('marcus', 'Marcus T.', 'Learning Django the hard way.'),
    ('aisha', 'Aisha K.', 'Writing a book, one page a day.'),
    ('jonas', 'Jonas L.', 'Payments, webhooks and coffee.'),
    ('tara', 'Tara M.', 'Running my first 10K.'),
]


class Command(BaseCommand):
    help = 'Fills a local database with the people and data from the mockups.'

    @transaction.atomic
    def handle(self, **options):
        if not settings.DEBUG:
            raise CommandError('This is only for a local database. Turn DEBUG on to use it.')
        if User.objects.filter(username=PEOPLE[0][0]).exists():
            raise CommandError('The demo data is already here.')

        people = {}
        for username, name, bio in PEOPLE:
            user = User.objects.create_user(
                f'{username}@example.com', username, PASSWORD, display_name=name,
                time_zone='Asia/Kolkata', email_confirmed_at=timezone.now())
            user.profile.bio = bio
            user.profile.onboarding_done = True
            user.profile.save()
            people[username] = user

        me = people['krissh_demo']
        self.add_habits(me)
        launch = self.add_goals(me)
        self.add_lists(me, launch)
        self.add_social(me, people)

        # Level 7 with 1,200 of 1,500 XP, like the mockup.
        me.profile.refresh_from_db()
        award_xp(me, [('demo:top-up', xp_to_reach(7) + 1200 - me.profile.xp_total)])
        self.stdout.write(f'Done. Log in as krissh_demo@example.com with "{PASSWORD}".')

    def add_habits(self, me):
        """A 12-day streak, with 2 of 3 done today."""
        today = today_for(me)
        first = first_honeycomb_day(today)
        habits = [
            Habit.objects.create(owner=me, name=name, position=index, created_on=first)
            for index, name in enumerate(['Build for an hour', 'Write 500 words', 'Go for a walk'])
        ]
        logs = []
        for back in range(2, (today - first).days + 1):
            if back == 12:
                continue  # The empty day right before the streak.
            how_many = 3 if back in (2, 5, 9) else 1 + back % 2 if back < 12 else back * 7 % 4
            logs += [
                HabitLog(habit=habit, date=today - timedelta(days=back)) for habit in habits[:how_many]]
        HabitLog.objects.bulk_create(logs)
        for habit in habits:
            mark_habit(habit, today - timedelta(days=1), True)
        for habit in habits[:2]:
            mark_habit(habit, today, True)

    def add_goals(self, me):
        goals = [
            ('Run a 10K', 2, ['Buy shoes', '5K without stopping', '8K without stopping', 'Race day']),
            ('Write 6 posts about building it', 4, [
                'Why I started', 'The logo', 'The data model', 'Login', 'Picking a stack', 'Launch']),
            ('Launch the DreamHive beta', 3, [
                'Waitlist page', 'Data model', 'Login works', 'Invite 10 people', 'Open to everyone']),
        ]
        for title, done, milestones in goals:
            goal = Goal.objects.create(owner=me, title=title)
            rows = [
                Milestone.objects.create(goal=goal, title=name, position=index)
                for index, name in enumerate(milestones)
            ]
            for milestone in rows[:done]:
                set_milestone_done(milestone, True)
        return goal

    def add_lists(self, me, launch):
        today = today_for(me)

        def at(hour, minute=0):
            return datetime.combine(today, time(hour, minute), tzinfo=zone_of(me))

        todos = [
            ('Draft launch email', today, launch), ('Fix waitlist error text', today, launch),
            ('Record demo walkthrough', today, None), ('Reply to beta feedback', today, None),
            ('Book dentist', None, None),
        ]
        for index, (title, due, goal) in enumerate(todos):
            Todo.objects.create(owner=me, title=title, due_date=due, goal=goal, position=index)
        for title, start, end in [
            ('Call with Priya', at(11), at(11, 30)), ('Build: login screens', at(14), at(16)),
            ('Evening run, 6K', at(18, 30), at(19, 15)),
        ]:
            Event.objects.create(owner=me, title=title, start_at=start, end_at=end)

        board = create_board(me, title='DreamHive beta', goal=launch)
        for column, cards in zip(board.columns.all(), [
            ['Bob stickers'], ['Invite emails', 'Empty states'], ['Login screens'], ['Waitlist page'],
        ]):
            for index, title in enumerate(cards):
                column.cards.create(
                    title=title, position=index, done_at=timezone.now() if column.is_done else None)
        JournalEntry.objects.create(
            owner=me, date=today, text='The login page finally works. I nearly gave up at lunch.')

    def add_social(self, me, people):
        for username in ('priya', 'marcus', 'jonas'):
            follow(me, people[username])
        for username in ('priya', 'aisha', 'tara'):
            follow(people[username], me)

        priya = people['priya']
        redesign = Goal.objects.create(owner=priya, title='Redesign the app')
        steps = [
            Milestone.objects.create(goal=redesign, title=title, position=index)
            for index, title in enumerate(['Audit', 'Wireframes', 'Onboarding', 'Dashboard'])
        ]
        for step in steps[:3]:
            set_milestone_done(step, True)

        webhooks = Post.objects.create(
            author=people['marcus'],
            text='Been stuck on payments all week. Anyone used webhooks with Django before?')
        Post.objects.create(
            author=priya, milestone=steps[2],
            text='Shipped the onboarding redesign today. Four screens down to two.')
        mine = Post.objects.create(author=me, text='Data model is done. It took three tries.')
        for username in ('tara', 'aisha', 'jonas', 'marcus', 'priya'):
            set_like(people[username], mine, True)

        reply = Comment.objects.create(post=webhooks, author=me, text='Two weeks for me. It gets better.')
        notify_comment(reply, None)
        answer = Comment.objects.create(
            post=webhooks, author=people['jonas'], parent=reply,
            text='Same here, webhooks took me two weeks.')
        notify_comment(answer, reply)
        notify_comment(Comment.objects.create(
            post=mine, author=people['marcus'], text='The error text fix is so good.'), None)
        recount(webhooks.pk)
        recount(mine.pk)
