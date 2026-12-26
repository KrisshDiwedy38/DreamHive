from django.db import transaction
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from common.dates import today_for
from common.ordering import next_position
from goals.models import Goal
from habits.models import Habit
from social.people import person_card, suggested_people
from social.services import follow

from .models import Profile, User

SUGGESTED_HABITS = [
    {'name': 'Build for an hour', 'times_per_week': 7},
    {'name': 'Read 10 pages', 'times_per_week': 7},
    {'name': 'Write 500 words', 'times_per_week': 7},
    {'name': 'Learn one new thing', 'times_per_week': 7},
    {'name': 'Sleep by 1 am', 'times_per_week': 7},
    {'name': 'Go for a walk', 'times_per_week': 4},
    {'name': 'Talk to one user', 'times_per_week': 3},
]


class NewHabitSerializer(serializers.ModelSerializer):
    class Meta:
        model = Habit
        fields = ['name', 'times_per_week']


class OnboardingSerializer(serializers.Serializer):
    goal = serializers.CharField(max_length=120, required=False, allow_blank=True)
    habits = NewHabitSerializer(many=True, required=False, max_length=3)
    follow = serializers.ListField(
        child=serializers.CharField(max_length=20), required=False, max_length=20)


class OnboardingView(APIView):
    def get(self, request):
        return Response({
            'habits': SUGGESTED_HABITS,
            'people': [person_card(person) for person in suggested_people(request.user, 6)],
        })


class OnboardingCompleteView(APIView):
    """An empty body means Skip. A second call changes nothing."""

    @transaction.atomic
    def post(self, request):
        serializer = OnboardingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data, user = serializer.validated_data, request.user

        # The lock makes a double tap wait here, and then find it already done.
        profile = Profile.objects.select_for_update().get(user=user)
        if not profile.onboarding_done:
            if data.get('goal'):
                Goal.objects.create(owner=user, title=data['goal'])
            for habit in data.get('habits', []):
                Habit.objects.create(
                    owner=user, created_on=today_for(user),
                    position=next_position(user.habits), **habit)
            names = [name.lower() for name in data.get('follow', [])]
            for person in User.objects.filter(username__in=names, is_active=True).exclude(pk=user.pk):
                follow(user, person)
            profile.onboarding_done = True
            profile.save(update_fields=['onboarding_done'])
        return Response({'onboarding_done': True})
