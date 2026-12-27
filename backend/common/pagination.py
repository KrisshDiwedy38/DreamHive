from urllib.parse import parse_qs, urlparse

from django.core.exceptions import ValidationError
from django.db import DataError
from rest_framework.exceptions import NotFound
from rest_framework.pagination import CursorPagination
from rest_framework.response import Response


class Pages(CursorPagination):
    """20 rows at a time: {"results": [...], "next": "<cursor or null>"}.

    A cursor remembers the last row that was shown, not a page number, so new rows at the
    top never cause repeats or gaps further down.
    """

    page_size = 20
    ordering = '-id'

    def paginate_queryset(self, queryset, request, view=None):
        try:
            return super().paginate_queryset(queryset, request, view)
        except (ValueError, ValidationError, DataError):
            if self.cursor_query_param not in request.query_params:
                raise  # Not the cursor's fault, so don't hide it.
            raise NotFound()  # Someone changed the cursor into something we can't look up.

    def get_paginated_response(self, data):
        link = self.get_next_link()
        cursor = parse_qs(urlparse(link).query)['cursor'][0] if link else None
        return Response({'results': data, 'next': cursor})


def paginate(view, queryset, serializer_class, ordering='-id', **context):
    """Send one page of a queryset."""
    pages = Pages()
    pages.ordering = ordering
    rows = pages.paginate_queryset(queryset, view.request, view)
    context['request'] = view.request
    return pages.get_paginated_response(serializer_class(rows, many=True, context=context).data)
