from datetime import timedelta

from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from common.dates import today_for
from common.ordering import next_position, renumber

from .models import Habit
from .serializers import HabitRangeSerializer, HabitSerializer
from .services import HabitHistory, first_honeycomb_day, history_of, mark_habit

MAX_DAYS = 371  # A year of whole weeks.


def habit_data(habit):
    history = HabitHistory([habit], today_for(habit.owner))
    return HabitSerializer(habit, context={'history': history}).data


class HabitsView(APIView):
    def get(self, request):
        query = HabitRangeSerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        history = history_of(request.user)
        last = query.validated_data.get('to', history.today)
        first = query.validated_data.get('from', first_honeycomb_day(last))
        if first > last:
            raise ValidationError('The first day has to be before the last one.')
        if (last - first).days + 1 > MAX_DAYS:
            raise ValidationError(f'Ask for {MAX_DAYS} days or fewer.')

        archived = query.validated_data['archived']
        shown = [h for h in history.habits if (h.archived_on is not None) == archived]
        return Response({
            'habits': HabitSerializer(
                shown, many=True, context={'history': history, 'first': first, 'last': last}).data,
            'streak': history.streak,
            'days': history.cells(first, last),
            'today': history.today,
        })

    @transaction.atomic
    def post(self, request):
        serializer = HabitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.validated_data.pop('archived', None)
        serializer.validated_data.pop('position', None)
        habit = serializer.save(
            owner=request.user,
            created_on=today_for(request.user),
            position=next_position(request.user.habits),
        )
        return Response(habit_data(habit), status=201)


class HabitView(APIView):
    def get_habit(self, pk):
        return get_object_or_404(Habit.objects.select_related('owner'), owner=self.request.user, pk=pk)

    @transaction.atomic
    def patch(self, request, pk):
        habit = self.get_habit(pk)
        serializer = HabitSerializer(habit, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        position = serializer.validated_data.pop('position', None)
        archived = serializer.validated_data.pop('archived', None)
        if archived is True and habit.archived_on is None:
            habit.archived_on = today_for(request.user)
        elif archived is False:
            habit.archived_on = None
        serializer.save()
        if position is not None:
            renumber(request.user.habits.all(), habit, position)
        return Response(habit_data(habit))

    @transaction.atomic
    def delete(self, request, pk):
        self.get_habit(pk).delete()
        renumber(request.user.habits.all())
        return Response(status=204)


class HabitLogView(APIView):
    def put(self, request, pk, day):
        return self.mark(pk, day, done=True)

    def delete(self, request, pk, day):
        return self.mark(pk, day, done=False)

    def mark(self, pk, day, done):
        habit = get_object_or_404(
            Habit.objects.select_related('owner'), owner=self.request.user, pk=pk)
        today = today_for(habit.owner)
        if day not in (today, today - timedelta(days=1)):
            raise ValidationError('You can only mark today or yesterday.')
        if habit.archived_on is not None:
            raise ValidationError('This habit is archived. Bring it back first.')
        reward = mark_habit(habit, day, done)
        history = history_of(habit.owner)
        return Response({
            'habit': HabitSerializer(habit, context={'history': history}).data,
            'day': history.cells(day, day)[0],
            'streak': history.streak,
            **reward,
        })
