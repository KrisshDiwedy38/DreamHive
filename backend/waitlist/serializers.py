from rest_framework import serializers
from rest_framework.validators import UniqueValidator

from common.fields import LowercaseEmailField

from .models import WaitlistEntry

ALREADY_JOINED = 'That email is already on the waitlist.'


class WaitlistEntrySerializer(serializers.ModelSerializer):
    # iexact also catches entries saved before emails were lower-cased.
    email = LowercaseEmailField(validators=[UniqueValidator(
        queryset=WaitlistEntry.objects.all(),
        lookup='iexact',
        message=ALREADY_JOINED,
    )])

    class Meta:
        model = WaitlistEntry
        fields = ['first_name', 'last_name', 'email']
