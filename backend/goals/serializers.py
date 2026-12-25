from rest_framework import serializers

from common.fields import OwnedField

from .models import Goal, Milestone, Todo
from .services import todo_section


class MilestoneSerializer(serializers.ModelSerializer):
    done = serializers.BooleanField(required=False)
    position = serializers.IntegerField(min_value=0, required=False)

    class Meta:
        model = Milestone
        fields = ['id', 'title', 'position', 'due_date', 'done', 'done_at']
        read_only_fields = ['done_at']

    def to_representation(self, milestone):
        milestone.done = milestone.done_at is not None
        return super().to_representation(milestone)


class NewMilestoneSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=120)
    due_date = serializers.DateField(required=False, allow_null=True)


class GoalSerializer(serializers.ModelSerializer):
    """Reads milestones from `goal.milestones.all()`, so prefetch them for a list."""

    done = serializers.BooleanField(required=False)

    class Meta:
        model = Goal
        fields = ['id', 'title', 'why', 'due_date', 'visibility', 'done', 'completed_at', 'created_at']
        read_only_fields = ['completed_at', 'created_at']

    def to_representation(self, goal):
        goal.done = goal.completed_at is not None
        data = super().to_representation(goal)
        milestones = list(goal.milestones.all())
        upcoming = next((m for m in milestones if m.done_at is None), None)
        data['done_count'] = sum(m.done_at is not None for m in milestones)
        data['total_count'] = len(milestones)
        data['next_milestone'] = MilestoneSerializer(upcoming).data if upcoming else None
        data['milestones'] = MilestoneSerializer(milestones, many=True).data
        if goal.owner_id != self.context['request'].user.pk:
            del data['visibility']  # How someone set it up is their business.
        return data


class NewGoalSerializer(GoalSerializer):
    milestones = NewMilestoneSerializer(many=True, required=False, max_length=50)

    class Meta(GoalSerializer.Meta):
        fields = ['title', 'why', 'due_date', 'visibility', 'milestones']
        read_only_fields = []


class TodoSerializer(serializers.ModelSerializer):
    """Needs `today` in the context to work out the section."""

    goal = OwnedField(Goal, allow_null=True, required=False)
    done = serializers.BooleanField(required=False)
    position = serializers.IntegerField(min_value=0, required=False)

    class Meta:
        model = Todo
        fields = ['id', 'title', 'goal', 'due_date', 'position', 'done', 'done_at']
        read_only_fields = ['done_at']

    def to_representation(self, todo):
        todo.done = todo.done_at is not None
        data = super().to_representation(todo)
        data['goal_title'] = todo.goal.title if todo.goal else None
        data['section'] = todo_section(todo, self.context['today'])
        return data


class PublicTodoSerializer(serializers.ModelSerializer):
    """For other people. It leaves out the goal, which could be private."""

    done = serializers.SerializerMethodField()

    class Meta:
        model = Todo
        fields = ['id', 'title', 'due_date', 'done']

    def get_done(self, todo):
        return todo.done_at is not None
