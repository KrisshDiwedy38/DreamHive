from django.db import IntegrityError, transaction
from rest_framework import generics
from rest_framework.permissions import AllowAny

from common.errors import field_error
from common.throttles import WaitlistThrottle

from .models import WaitlistEntry
from .serializers import ALREADY_JOINED, WaitlistEntrySerializer


class WaitlistCreateView(generics.CreateAPIView):
    # No login here at all, so being logged in to the app or the admin can't get in the way.
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [WaitlistThrottle]
    queryset = WaitlistEntry.objects.all()
    serializer_class = WaitlistEntrySerializer

    def perform_create(self, serializer):
        try:
            with transaction.atomic():
                serializer.save()
        except IntegrityError:
            # The same email joined between our check and the save. The database decides.
            raise field_error('email', ALREADY_JOINED)
