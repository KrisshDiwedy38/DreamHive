from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Profile
from goals.serializers import GoalSerializer, TodoSerializer
from goals.services import current_todos, todo_section
from habits.serializers import HabitSerializer
from habits.services import history_of
from planner.serializers import EventSerializer
from planner.services import events_between
from social.posts import following_feed
from social.serializers import PostSerializer

from .levels import level_details


class DashboardView(APIView):
    """Everything on the dashboard in one call. The number of queries never grows with
    the number of goals, habits or to-dos."""

    def get(self, request):
        user, context = request.user, {'request': request}
        history = history_of(user)
        today = history.today
        habits = [habit for habit in history.habits if habit.archived_on is None]
        goals = user.goals.filter(completed_at=None).order_by('-created_at', '-id')
        todos = [
            todo for todo in current_todos(user) if todo_section(todo, today) in ('today', 'done')]
        posts = following_feed(user).exclude(author=user).order_by('-id')[:2]
        return Response({
            'today': today,
            'streak': history.streak,
            'habits': HabitSerializer(habits, many=True, context={'history': history}).data,
            'days': history.cells(),
            'goals': GoalSerializer(
                goals.prefetch_related('milestones'), many=True, context=context).data,
            'events': EventSerializer(
                events_between(user, today, today), many=True, context=context).data,
            'todos': TodoSerializer(todos, many=True, context={'today': today}).data,
            'posts': PostSerializer(posts, many=True, context=context).data,
            **level_details(Profile.objects.get(user=user).xp_total),
        })
