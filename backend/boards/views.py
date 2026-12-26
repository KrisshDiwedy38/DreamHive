from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from common.errors import Conflict
from common.ordering import next_position, renumber

from .models import Board, BoardColumn, Card
from .serializers import (
    BoardSerializer,
    CardSerializer,
    ColumnSerializer,
    FullBoardSerializer,
    MoveSerializer,
)
from .services import create_board, lock_board, move_card


def full_board(request, pk):
    board = get_object_or_404(
        Board.objects.select_related('goal').prefetch_related('columns__cards'),
        owner=request.user, pk=pk)
    return FullBoardSerializer(board, context={'request': request}).data


class BoardsView(APIView):
    def get(self, request):
        boards = request.user.boards.select_related('goal').order_by('id').annotate(
            card_count=Count('columns__cards'),
            done_count=Count('columns__cards', filter=Q(columns__is_done=True)))
        rows = BoardSerializer(boards, many=True, context={'request': request}).data
        return Response([
            {**row, 'card_count': board.card_count, 'done_count': board.done_count}
            for row, board in zip(rows, boards)
        ])

    def post(self, request):
        serializer = BoardSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        board = create_board(request.user, **serializer.validated_data)
        return Response(full_board(request, board.pk), status=201)


class BoardView(APIView):
    def get(self, request, pk):
        return Response(full_board(request, pk))

    def patch(self, request, pk):
        board = get_object_or_404(Board, owner=request.user, pk=pk)
        serializer = BoardSerializer(
            board, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(full_board(request, pk))

    def delete(self, request, pk):
        get_object_or_404(Board, owner=request.user, pk=pk).delete()
        return Response(status=204)


class BoardColumnsView(APIView):
    @transaction.atomic
    def post(self, request, pk):
        board = get_object_or_404(Board, owner=request.user, pk=pk)
        serializer = ColumnSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        lock_board(pk)
        serializer.validated_data.pop('position', None)
        serializer.save(board=board, position=next_position(board.columns))
        return Response(serializer.data, status=201)


class ColumnView(APIView):
    def get_column(self, pk):
        return get_object_or_404(BoardColumn, board__owner=self.request.user, pk=pk)

    @transaction.atomic
    def patch(self, request, pk):
        column = self.get_column(pk)
        serializer = ColumnSerializer(column, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        position = serializer.validated_data.pop('position', None)
        lock_board(column.board_id)
        serializer.save()
        if position is not None:
            renumber(BoardColumn.objects.filter(board=column.board_id), column, position)
        return Response(ColumnSerializer(column).data)

    @transaction.atomic
    def delete(self, request, pk):
        column = self.get_column(pk)
        lock_board(column.board_id)
        if column.is_done:
            raise ValidationError("The done column can't be deleted. You can rename it.")
        if column.cards.exists():
            raise Conflict('Move its cards first.')
        column.delete()
        renumber(BoardColumn.objects.filter(board=column.board_id))
        return Response(status=204)


class ColumnCardsView(APIView):
    @transaction.atomic
    def post(self, request, pk):
        column = get_object_or_404(BoardColumn, board__owner=request.user, pk=pk)
        serializer = CardSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        lock_board(column.board_id)
        serializer.save(
            column=column, position=next_position(column.cards),
            done_at=timezone.now() if column.is_done else None)
        return Response(serializer.data, status=201)


class CardView(APIView):
    def get_card(self, pk):
        return get_object_or_404(
            Card.objects.select_related('column'), column__board__owner=self.request.user, pk=pk)

    def patch(self, request, pk):
        card = self.get_card(pk)
        serializer = CardSerializer(card, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        for field, value in serializer.validated_data.items():
            setattr(card, field, value)
        # Only these fields, so an edit can't undo a move that happened at the same moment.
        card.save(update_fields=list(serializer.validated_data))
        return Response(serializer.data)

    @transaction.atomic
    def delete(self, request, pk):
        card = self.get_card(pk)
        lock_board(card.column.board_id)
        column_id = card.column_id
        card.delete()
        renumber(Card.objects.filter(column=column_id))
        return Response(status=204)


class MoveCardView(APIView):
    def post(self, request, pk):
        card = get_object_or_404(
            Card.objects.select_related('column'), column__board__owner=request.user, pk=pk)
        serializer = MoveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        column = get_object_or_404(
            BoardColumn, board=card.column.board_id, pk=serializer.validated_data['column'])
        card = move_card(card, column, serializer.validated_data['position'])
        return Response(CardSerializer(card).data)
