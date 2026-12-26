from rest_framework import serializers

from .uploads import photo_url, valid_photo_key


class LowercaseEmailField(serializers.EmailField):
    """Emails are always saved in lower case, so one person can't sign up twice."""

    def to_internal_value(self, data):
        return super().to_internal_value(data).lower()


class PhotoField(serializers.CharField):
    """Takes the key from POST /uploads and gives back a link to the photo."""

    def __init__(self, **kwargs):
        super().__init__(max_length=100, allow_blank=True, required=False, **kwargs)

    def to_internal_value(self, data):
        key = super().to_internal_value(data)
        if key and not valid_photo_key(self.context['request'].user, key):
            raise serializers.ValidationError("We couldn't find that photo. Upload it again.")
        return key

    def to_representation(self, key):
        return photo_url(key)


class OwnedField(serializers.PrimaryKeyRelatedField):
    """The id of something the person owns. Anyone else's looks like it doesn't exist."""

    default_error_messages = {
        'does_not_exist': "We couldn't find that one.",
        'incorrect_type': 'Pick one from the list.',
    }

    def __init__(self, model, **kwargs):
        self.model = model
        super().__init__(queryset=model.objects.all(), **kwargs)

    def get_queryset(self):
        return self.model.objects.filter(owner=self.context['request'].user)
