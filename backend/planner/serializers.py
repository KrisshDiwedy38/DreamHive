from rest_framework import serializers

from common.dates import sensible_date, zone_of
from common.fields import OwnedField
from goals.models import Goal

from .models import Event
from .services import event_days


class EventTimeField(serializers.DateTimeField):
    def enforce_timezone(self, value):
        sensible_date(value)  # First, because moving year 1 to another time zone crashes.
        return super().enforce_timezone(value)


class EventSerializer(serializers.ModelSerializer):
    """`first_day` and `last_day` say which days to draw it on, in the viewer's time zone."""

    goal = OwnedField(Goal, allow_null=True, required=False)

    class Meta:
        model = Event
        fields = ['id', 'title', 'all_day', 'start_at', 'end_at', 'start_date', 'end_date',
                  'goal', 'visibility']

    def get_fields(self):
        fields = super().get_fields()
        user = self.context['request'].user
        if user.is_authenticated:
            # Times without an offset are read, and all times shown, in the person's zone.
            zone = zone_of(user)
            fields['start_at'] = EventTimeField(
                required=False, allow_null=True, default_timezone=zone)
            fields['end_at'] = EventTimeField(
                required=False, allow_null=True, default_timezone=zone)
        return fields

    def validate(self, data):
        def value(field):
            return data[field] if field in data else getattr(self.instance, field, None)

        used, unused = ('start_at', 'end_at'), ('start_date', 'end_date')
        if value('all_day'):
            used, unused = unused, used
        start, end = (value(field) for field in used)
        if start is None:
            raise serializers.ValidationError({used[0]: 'Pick when it starts.'})
        if end is None:
            raise serializers.ValidationError({used[1]: 'Pick when it ends.'})
        for field, moment in zip(used, (start, end)):
            try:
                sensible_date(moment)
            except serializers.ValidationError as error:
                raise serializers.ValidationError({field: error.detail})
        if end < start:
            raise serializers.ValidationError({used[1]: 'It has to end after it starts.'})
        return {**data, unused[0]: None, unused[1]: None}

    def to_representation(self, event):
        data = super().to_representation(event)
        viewer = self.context['request'].user
        is_owner = event.owner_id == viewer.pk
        data['first_day'], data['last_day'] = event_days(
            event, viewer if viewer.is_authenticated else event.owner)
        if not is_owner:
            del data['visibility'], data['goal']  # The goal could be private.
        return data
