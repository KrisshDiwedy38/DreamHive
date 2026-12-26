def next_position(queryset):
    """The position after the last row."""
    last = queryset.order_by('-position').values_list('position', flat=True).first()
    return 0 if last is None else last + 1


def renumber(queryset, moved=None, position=None):
    """Make positions 0, 1, 2... with no gaps, and optionally put one row at a new place.

    Call it inside a transaction. The lock makes a second move wait for the first one
    (Postgres does this per row, SQLite locks the whole file).
    """
    rows = list(queryset.select_for_update().order_by('position', 'id'))
    if moved is not None:
        rows = [row for row in rows if row.pk != moved.pk]
        rows.insert(max(0, min(position, len(rows))), moved)

    changed = []
    for index, row in enumerate(rows):
        if row.position != index:
            row.position = index
            changed.append(row)
    queryset.model.objects.bulk_update(changed, ['position'])
