from datetime import timedelta

from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from common.dates import sensible_date

from .models import Event
from .serializers import EventSerializer
from .services import due_between, events_between

MAX_DAYS = 62


class RangeSerializer(serializers.Serializer):
    def get_fields(self):  # `from` is a reserved word in Python, so it can't be a class field.
        return {
            'from': serializers.DateField(validators=[sensible_date]),
            'to': serializers.DateField(validators=[sensible_date]),
        }


class CalendarView(APIView):
    def get(self, request):
        query = RangeSerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        first, last = query.validated_data['from'], query.validated_data['to']
        if first > last:
            raise ValidationError('The first day has to be before the last one.')
        if last - first >= timedelta(days=MAX_DAYS):
            raise ValidationError(f'Ask for {MAX_DAYS} days or fewer.')
        events = events_between(request.user, first, last)
        return Response({
            'events': EventSerializer(events, many=True, context={'request': request}).data,
            'due': due_between(request.user, first, last),
        })


class EventsView(APIView):
    def post(self, request):
        serializer = EventSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save(owner=request.user)
        return Response(serializer.data, status=201)


class EventView(APIView):
    def patch(self, request, pk):
        event = get_object_or_404(Event, owner=request.user, pk=pk)
        serializer = EventSerializer(
            event, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def delete(self, request, pk):
        get_object_or_404(Event, owner=request.user, pk=pk).delete()
        return Response(status=204)
