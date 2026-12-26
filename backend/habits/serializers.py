from rest_framework import serializers

from common.dates import sensible_date

from .models import Habit
from .streaks import habit_streak


class HabitSerializer(serializers.ModelSerializer):
    """Pass a HabitHistory as `history`, and `first` and `last` for the days to list."""

    archived = serializers.BooleanField(required=False)
    position = serializers.IntegerField(min_value=0, required=False)

    class Meta:
        model = Habit
        fields = ['id', 'name', 'times_per_week', 'visibility', 'position', 'archived',
                  'created_on', 'archived_on']
        read_only_fields = ['created_on', 'archived_on']

    def to_representation(self, habit):
        habit.archived = habit.archived_on is not None
        data = super().to_representation(habit)
        history = self.context['history']
        days = history.days_by_habit[habit.id]
        data['streak'] = habit_streak(habit.times_per_week, days, history.today)
        data['done_today'] = history.today in days
        if 'first' in self.context:
            data['days'] = sorted(
                day for day in days if self.context['first'] <= day <= self.context['last'])
        return data


class HabitRangeSerializer(serializers.Serializer):
    # `from` is a reserved word in Python, so these two get their names in a dict.
    archived = serializers.BooleanField(default=False)

    def get_fields(self):
        return {
            **super().get_fields(),
            'from': serializers.DateField(required=False, validators=[sensible_date]),
            'to': serializers.DateField(required=False, validators=[sensible_date]),
        }
