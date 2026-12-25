from django.db.models import F
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from common.dates import today_for
from common.errors import Conflict
from common.pagination import paginate

from .models import JournalEntry

PREVIEW_LENGTH = 120


class EntrySerializer(serializers.ModelSerializer):
    class Meta:
        model = JournalEntry
        fields = ['date', 'text', 'version']


class PreviewSerializer(serializers.BaseSerializer):
    def to_representation(self, entry):
        first_line = next((line.strip() for line in entry.text.splitlines() if line.strip()), '')
        return {'date': entry.date, 'preview': first_line[:PREVIEW_LENGTH]}


class SaveSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=50_000, allow_blank=True, trim_whitespace=False)
    version = serializers.IntegerField(min_value=0)


class JournalView(APIView):
    def get(self, request):
        return paginate(self, request.user.journal_entries.all(), PreviewSerializer, ordering='-date')


class EntryView(APIView):
    def get(self, request, day):
        entry = get_object_or_404(JournalEntry, owner=request.user, date=day)
        return Response(EntrySerializer(entry).data)

    def put(self, request, day):
        """Save only if nobody saved since the version this text started from."""
        if day > today_for(request.user):
            raise ValidationError("You can't write in a day that hasn't come yet.")
        serializer = SaveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        text, version = serializer.validated_data['text'], serializer.validated_data['version']
        entries = JournalEntry.objects.filter(owner=request.user, date=day)

        # One database step each, so two saves at the same moment can't both win.
        if version == 0:
            _, saved = entries.get_or_create(
                owner=request.user, date=day, defaults={'text': text})
        else:
            saved = entries.filter(version=version).update(text=text, version=F('version') + 1)

        entry = entries.first()
        if not saved:
            raise Conflict(
                'This entry was changed somewhere else.',
                text=entry.text if entry else '',
                version=entry.version if entry else 0,
            )
        return Response(EntrySerializer(entry).data)

    def delete(self, request, day):
        get_object_or_404(JournalEntry, owner=request.user, date=day).delete()
        return Response(status=204)
