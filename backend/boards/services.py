from django.db import transaction
from django.utils import timezone

from common.ordering import renumber

from .models import Board, BoardColumn

FIRST_COLUMNS = ('Ideas', 'To do', 'Doing', 'Done')


@transaction.atomic
def create_board(owner, **data):
    board = Board.objects.create(owner=owner, **data)
    BoardColumn.objects.bulk_create(
        BoardColumn(board=board, title=title, position=index, is_done=title == 'Done')
        for index, title in enumerate(FIRST_COLUMNS))
    return board


def lock_board(board_id):
    """Changes to one board take turns, so two moves at once can't mix up the order."""
    return Board.objects.select_for_update().get(pk=board_id)


@transaction.atomic
def move_card(card, column, position):
    """Put a card at a position in a column of the same board. No XP for cards."""
    lock_board(column.board_id)
    card.refresh_from_db()
    old_column = card.column
    if old_column.pk != column.pk:
        card.column = column
    if column.is_done:
        card.done_at = card.done_at or timezone.now()
    else:
        card.done_at = None
    card.save(update_fields=['column', 'done_at'])
    renumber(column.cards.all(), card, position)
    if old_column.pk != column.pk:
        renumber(old_column.cards.all())  # Close the gap it left behind.
    return card
