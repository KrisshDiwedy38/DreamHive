from rest_framework import serializers

from common.fields import OwnedField
from goals.models import Goal

from .models import Board, BoardColumn, Card


class CardSerializer(serializers.ModelSerializer):
    class Meta:
        model = Card
        fields = ['id', 'column', 'title', 'notes', 'position', 'due_date', 'done_at']
        read_only_fields = ['column', 'position', 'done_at']  # Moving has its own endpoint.


class ColumnSerializer(serializers.ModelSerializer):
    position = serializers.IntegerField(min_value=0, required=False)
    cards = CardSerializer(many=True, read_only=True)

    class Meta:
        model = BoardColumn
        fields = ['id', 'title', 'position', 'is_done', 'cards']
        read_only_fields = ['is_done']


class BoardSerializer(serializers.ModelSerializer):
    goal = OwnedField(Goal, allow_null=True, required=False)
    goal_title = serializers.CharField(source='goal.title', read_only=True, default=None)

    class Meta:
        model = Board
        fields = ['id', 'title', 'goal', 'goal_title']


class FullBoardSerializer(BoardSerializer):
    columns = ColumnSerializer(many=True, read_only=True)

    class Meta(BoardSerializer.Meta):
        fields = [*BoardSerializer.Meta.fields, 'columns']


class MoveSerializer(serializers.Serializer):
    column = serializers.IntegerField()
    position = serializers.IntegerField(min_value=0)
