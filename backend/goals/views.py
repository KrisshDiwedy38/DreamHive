from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticatedOrReadOnly
from rest_framework.response import Response
from rest_framework.views import APIView

from common.dates import today_for
from common.ordering import next_position, renumber
from common.visibility import SimpleVisibility, visible_to
from planner.serializers import EventSerializer
from social.people import person_data

from . import services
from .models import Goal, Milestone, Todo
from .serializers import (
    GoalSerializer,
    MilestoneSerializer,
    NewGoalSerializer,
    PublicTodoSerializer,
    TodoSerializer,
)


def goal_data(request, goal):
    return GoalSerializer(goal, context={'request': request}).data


class GoalsView(APIView):
    def get(self, request):
        status = request.query_params.get('status', 'active')
        if status not in ('active', 'finished'):
            raise ValidationError('Use status=active or status=finished.')
        goals = request.user.goals.filter(completed_at__isnull=status == 'active')
        goals = goals.order_by('-created_at', '-id').prefetch_related('milestones')
        return Response(GoalSerializer(goals, many=True, context={'request': request}).data)

    @transaction.atomic
    def post(self, request):
        serializer = NewGoalSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        milestones = serializer.validated_data.pop('milestones', [])
        goal = Goal.objects.create(owner=request.user, **serializer.validated_data)
        Milestone.objects.bulk_create(
            Milestone(goal=goal, position=index, **data) for index, data in enumerate(milestones))
        return Response(goal_data(request, goal), status=201)


class GoalView(APIView):
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get(self, request, pk):
        goal = get_object_or_404(
            Goal.objects.filter(visible_to(request.user, 'goals'))
            .select_related('owner__profile', 'owner__privacy').prefetch_related('milestones'),
            pk=pk)
        is_owner = goal.owner_id == request.user.pk
        events = goal.events.filter(visible_to(request.user, 'calendar')).order_by('id')
        return Response({
            **goal_data(request, goal),
            'owner': person_data(goal.owner),
            'todos': self.linked_todos(goal, is_owner),
            'boards': list(goal.boards.order_by('id').values('id', 'title')) if is_owner else [],
            'events': EventSerializer(events, many=True, context={'request': request}).data,
        })

    def linked_todos(self, goal, is_owner):
        if is_owner:
            todos = services.current_todos(goal.owner).filter(goal=goal)
            return TodoSerializer(todos, many=True, context={'today': today_for(goal.owner)}).data
        if goal.owner.privacy.todos == SimpleVisibility.PUBLIC:
            return PublicTodoSerializer(
                services.current_todos(goal.owner).filter(goal=goal), many=True).data
        return []

    @transaction.atomic
    def patch(self, request, pk):
        goal = get_object_or_404(Goal, owner=request.user, pk=pk)
        serializer = GoalSerializer(goal, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        done = serializer.validated_data.pop('done', None)
        serializer.save()
        reward = {}
        if done is not None and done != (goal.completed_at is not None):
            if goal.milestones.exists():
                raise ValidationError('This goal has milestones. Tick those instead.')
            reward = services.set_goal_done(goal, done)
            goal.refresh_from_db()
        return Response({**goal_data(request, goal), **reward})

    def delete(self, request, pk):
        get_object_or_404(Goal, owner=request.user, pk=pk).delete()
        return Response(status=204)


class GoalMilestonesView(APIView):
    @transaction.atomic
    def post(self, request, pk):
        goal = get_object_or_404(Goal, owner=request.user, pk=pk)
        serializer = MilestoneSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.validated_data.pop('done', None)
        serializer.validated_data.pop('position', None)
        milestone = serializer.save(goal=goal, position=next_position(goal.milestones))
        services.update_goal_progress(goal)
        goal.refresh_from_db()
        return Response(
            {'milestone': MilestoneSerializer(milestone).data, 'goal': goal_data(request, goal)},
            status=201)


class MilestoneView(APIView):
    def get_milestone(self, pk):
        return get_object_or_404(
            Milestone.objects.select_related('goal'), goal__owner=self.request.user, pk=pk)

    @transaction.atomic
    def patch(self, request, pk):
        milestone = self.get_milestone(pk)
        serializer = MilestoneSerializer(milestone, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        done = serializer.validated_data.pop('done', None)
        position = serializer.validated_data.pop('position', None)
        serializer.save()
        if position is not None:
            renumber(milestone.goal.milestones.all(), milestone, position)
        reward = {} if done is None else services.set_milestone_done(milestone, done)
        goal = Goal.objects.get(pk=milestone.goal_id)
        return Response({
            'milestone': MilestoneSerializer(milestone).data,
            'goal': goal_data(request, goal),
            **reward,
        })

    @transaction.atomic
    def delete(self, request, pk):
        milestone = self.get_milestone(pk)
        goal = milestone.goal
        milestone.delete()
        renumber(goal.milestones.all())
        # Deleting the only open milestone leaves them all done, so the goal finishes.
        reward = services.update_goal_progress(goal)
        goal.refresh_from_db()
        return Response({'goal': goal_data(request, goal), **reward})


class GoalActivityView(APIView):
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get(self, request, pk):
        goal = get_object_or_404(
            Goal.objects.filter(visible_to(request.user, 'goals')).select_related('owner__privacy'),
            pk=pk)
        return Response(services.goal_activity(goal, request.user))


class TodosView(APIView):
    def get(self, request):
        todos = services.current_todos(request.user)
        goal_id = request.query_params.get('goal')
        if goal_id:
            if not goal_id.isdecimal():
                raise ValidationError({'goal': ['Pick one from the list.']})
            todos = todos.filter(goal=get_object_or_404(Goal, owner=request.user, pk=goal_id))
        return Response(TodoSerializer(todos, many=True, context={'today': today_for(request.user)}).data)

    @transaction.atomic
    def post(self, request):
        context = {'request': request, 'today': today_for(request.user)}
        serializer = TodoSerializer(data=request.data, context=context)
        serializer.is_valid(raise_exception=True)
        serializer.validated_data.pop('done', None)
        serializer.validated_data.pop('position', None)
        serializer.save(owner=request.user, position=next_position(request.user.todos))
        return Response(serializer.data, status=201)


class TodoView(APIView):
    @transaction.atomic
    def patch(self, request, pk):
        todo = get_object_or_404(Todo.objects.select_for_update(), owner=request.user, pk=pk)
        context = {'request': request, 'today': today_for(request.user)}
        serializer = TodoSerializer(todo, data=request.data, partial=True, context=context)
        serializer.is_valid(raise_exception=True)
        done = serializer.validated_data.pop('done', None)
        position = serializer.validated_data.pop('position', None)
        serializer.save()
        if position is not None:
            renumber(request.user.todos.all(), todo, position)
        reward = {} if done is None else services.set_todo_done(todo, done)
        return Response({**TodoSerializer(todo, context=context).data, **reward})

    def delete(self, request, pk):
        get_object_or_404(Todo, owner=request.user, pk=pk).delete()
        return Response(status=204)
