from django.utils import timezone

from boards.models import Board
from common.testing import ApiTestCase

from .models import Goal, Todo


class GoalActivityTests(ApiTestCase):
    def test_strangers_only_count_what_is_public(self):
        owner = self.person('mia')
        goal = Goal.objects.create(owner=owner, title='Run', visibility='public')
        Todo.objects.create(owner=owner, goal=goal, title='x', done_at=timezone.now())
        board = Board.objects.create(owner=owner, goal=goal, title='x')
        column = board.columns.create(title='x', position=0)
        column.cards.create(title='x', position=0, done_at=timezone.now())

        def total(viewer):
            return self.logged_in(viewer).get(f'/api/goals/{goal.pk}/activity').data['total']

        stranger = self.person('leo')
        self.assertEqual(total(owner), 2)
        self.assertEqual(total(stranger), 0)  # To-dos are private unless you change that.
        owner.privacy.todos = 'public'
        owner.privacy.save()
        self.assertEqual(total(stranger), 1)  # The to-do, but never the card.
