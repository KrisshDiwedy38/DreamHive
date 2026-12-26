from rest_framework import generics
from rest_framework.permissions import AllowAny

from .models import WaitlistEntry
from .serializers import WaitlistEntrySerializer


class WaitlistCreateView(generics.CreateAPIView):
    # No login here at all, so being logged in to the app or the admin can't get in the way.
    authentication_classes = []
    permission_classes = [AllowAny]
    queryset = WaitlistEntry.objects.all()
    serializer_class = WaitlistEntrySerializer
