from django.conf import settings
from django.db import transaction
from rest_framework import serializers

from common.dates import today_for
from common.fields import LowercaseEmailField, PhotoField
from progress.levels import level_details
from social.services import delete_unused_photo
from waitlist.models import WaitlistEntry

from .models import PrivacySettings, Profile, User
from .validators import check_password_strength, check_time_zone, username_problem

EMAIL_TAKEN = 'That email is already in use. Log in instead?'


class PasswordField(serializers.CharField):
    def __init__(self, **kwargs):
        # Spaces count in a password. The limit stops someone sending us a novel to hash.
        super().__init__(max_length=128, trim_whitespace=False, write_only=True, **kwargs)


class SignupSerializer(serializers.Serializer):
    display_name = serializers.CharField(max_length=50)
    username = serializers.CharField(max_length=20)
    email = LowercaseEmailField(max_length=254)
    password = PasswordField()
    time_zone = serializers.CharField(max_length=64, validators=[check_time_zone])

    def validate_username(self, username):
        problem = username_problem(username)
        if problem:
            raise serializers.ValidationError(problem)
        return username.lower()

    def validate_email(self, email):
        if User.objects.filter(email=email).exists():
            raise serializers.ValidationError(EMAIL_TAKEN)
        return email

    def validate(self, data):
        if settings.SIGNUP_REQUIRES_INVITE and not WaitlistEntry.objects.filter(
                email__iexact=data['email'], invited_at__isnull=False).exists():
            raise serializers.ValidationError(
                "DreamHive is invite only right now. Join the waitlist and we'll email you.")
        check_password_strength(
            data['password'], User(email=data['email'], username=data['username']))
        return data


class LoginSerializer(serializers.Serializer):
    email = LowercaseEmailField(max_length=254)
    password = PasswordField()


class EmailSerializer(serializers.Serializer):
    email = LowercaseEmailField(max_length=254)


class TokenSerializer(serializers.Serializer):
    token = serializers.CharField(max_length=2000)


class ResetSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=100)
    token = serializers.CharField(max_length=200)
    password = PasswordField()


class CurrentPasswordSerializer(serializers.Serializer):
    current_password = PasswordField()

    def validate_current_password(self, password):
        if not self.context['request'].user.check_password(password):
            raise serializers.ValidationError("That's not your current password.")
        return password


class ChangePasswordSerializer(CurrentPasswordSerializer):
    password = PasswordField()

    def validate(self, data):
        check_password_strength(data['password'], self.context['request'].user)
        return data


class ChangeEmailSerializer(CurrentPasswordSerializer):
    email = LowercaseEmailField(max_length=254)

    def validate_email(self, email):
        if email == self.context['request'].user.email:
            raise serializers.ValidationError("That's already your email.")
        if User.objects.filter(email=email).exists():
            raise serializers.ValidationError('That email is already in use.')
        return email


class PrivacySerializer(serializers.ModelSerializer):
    class Meta:
        model = PrivacySettings
        fields = ['goals', 'habits', 'calendar', 'todos']


class ProfileSerializer(serializers.ModelSerializer):
    """PATCH /me. time_zone is on User, everything else is on Profile."""

    photo = PhotoField()
    time_zone = serializers.CharField(
        source='user.time_zone', max_length=64, validators=[check_time_zone])

    class Meta:
        model = Profile
        fields = ['display_name', 'bio', 'photo', 'link', 'theme', 'time_zone']

    def update(self, profile, data):
        old_photo = profile.photo
        user_data = data.pop('user', None)
        if user_data:
            profile.user.time_zone = user_data['time_zone']
            profile.user.save(update_fields=['time_zone'])
        for field, value in data.items():
            setattr(profile, field, value)
        # Only the changed fields, so XP earned at the same moment isn't overwritten.
        profile.save(update_fields=list(data))
        if old_photo != profile.photo:
            transaction.on_commit(lambda: delete_unused_photo(old_photo))
        return profile


def me_data(user):
    """Everything the app needs to know about the person who is logged in."""
    profile = Profile.objects.select_related('user').get(user=user)
    return {
        'username': user.username,
        'email': user.email,
        'email_confirmed': user.email_confirmed_at is not None,
        **ProfileSerializer(profile).data,
        **level_details(profile.xp_total),
        'onboarding_done': profile.onboarding_done,
        'today': today_for(user),  # The app never works out the date by itself.
        'privacy': PrivacySerializer(PrivacySettings.objects.get(user=user)).data,
    }
