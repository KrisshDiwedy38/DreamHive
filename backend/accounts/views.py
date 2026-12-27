from django.contrib.auth import authenticate
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError

from common import throttles
from common.auth import REFRESH_COOKIE, end_session, start_session
from common.errors import field_error
from common.views import PublicWriteView

from . import emails, services
from .models import User
from .serializers import (
    EMAIL_TAKEN,
    ChangeEmailSerializer,
    ChangePasswordSerializer,
    CurrentPasswordSerializer,
    EmailSerializer,
    LoginSerializer,
    PrivacySerializer,
    ProfileSerializer,
    ResetSerializer,
    SignupSerializer,
    TokenSerializer,
    me_data,
)
from .validators import check_password_strength, username_problem


def checked(serializer_class, request, *args, **kwargs):
    """The cleaned request body. Raises a 400 with field errors if it's wrong."""
    serializer = serializer_class(
        *args, data=request.data, context={'request': request}, **kwargs)
    serializer.is_valid(raise_exception=True)
    return serializer


@method_decorator(ensure_csrf_cookie, name='dispatch')
class CsrfView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'detail': 'ok'})


class UsernameAvailableView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [throttles.UsernameCheckThrottle]

    def get(self, request):
        problem = username_problem(request.query_params.get('u', ''))
        if problem:
            return Response({'available': False, 'reason': problem})
        return Response({'available': True})


class SignupView(PublicWriteView):
    throttle_classes = [throttles.SignupThrottle]

    def post(self, request):
        data = checked(SignupSerializer, request).validated_data
        try:
            user = User.objects.create_user(**data)
        except IntegrityError:
            # Someone took the username or email after our check. The database decides.
            if User.objects.filter(email=data['email']).exists():
                raise field_error('email', EMAIL_TAKEN)
            raise field_error('username', 'That username is taken. Try another one.')
        emails.send_confirm_link(user)
        return start_session(Response(me_data(user), status=201), user)


class VerifyEmailView(PublicWriteView):
    """Opened from an email. Used after sign up and when someone changes their address."""

    def post(self, request):
        token = checked(TokenSerializer, request).validated_data['token']
        user, address = emails.read_confirm_token(token)
        if user is None:
            raise ValidationError("That link doesn't work any more. Ask for a new one.")
        old_email = user.email
        user.email = address
        user.email_confirmed_at = user.email_confirmed_at or timezone.now()
        try:
            with transaction.atomic():
                user.save(update_fields=['email', 'email_confirmed_at'])
        except IntegrityError:
            raise ValidationError('That email is already in use.')
        if old_email != user.email:
            emails.send_email_changed(user, old_email)
        return Response({'email': user.email, 'email_confirmed': True})


class ResendVerifyView(APIView):
    throttle_classes = [throttles.SendEmailThrottle]

    def post(self, request):
        if request.user.email_confirmed_at is None:
            emails.send_confirm_link(request.user)
        return Response({'detail': 'We sent the link again. Check your inbox.'})


class LoginView(PublicWriteView):
    throttle_classes = [
        throttles.LoginIpThrottle, throttles.LoginEmailIpThrottle, throttles.LoginEmailThrottle]

    def post(self, request):
        data = checked(LoginSerializer, request).validated_data
        user = authenticate(request, username=data['email'], password=data['password'])
        if user is None:
            raise ValidationError('Email or password is wrong.')
        return start_session(Response(me_data(user)), user)


class RefreshView(PublicWriteView):
    def post(self, request):
        try:
            user = services.use_refresh_token(request.COOKIES.get(REFRESH_COOKIE, ''))
        except TokenError:
            return end_session(Response({'detail': 'Please log in again.'}, status=401))
        return start_session(Response({'detail': 'ok'}), user)


class LogoutView(PublicWriteView):
    def post(self, request):
        try:
            services.use_refresh_token(request.COOKIES.get(REFRESH_COOKIE, ''))
        except TokenError:
            pass  # Already used or expired. Logging out should work anyway.
        return end_session(Response({'detail': 'ok'}))


class ForgotPasswordView(PublicWriteView):
    throttle_classes = [
        throttles.ResetIpThrottle, throttles.ResetEmailIpThrottle, throttles.ResetEmailThrottle]

    def post(self, request):
        email = checked(EmailSerializer, request).validated_data['email']
        user = User.objects.filter(email=email, is_active=True).first()
        if user:
            emails.send_reset_link(user)
        return Response({'detail': 'If that email has an account, we sent it a link.'})


class ResetPasswordView(PublicWriteView):
    def post(self, request):
        data = checked(ResetSerializer, request).validated_data
        with transaction.atomic():
            user = emails.user_from_reset_link(data['uid'], data['token'])
            if user is None:
                raise ValidationError("That link doesn't work any more. Ask for a new one.")
            check_password_strength(data['password'], user)
            user.set_password(data['password'])
            user.save(update_fields=['password'])  # This also ends every open session.
        return end_session(Response({'detail': 'Your password is changed. Log in with it.'}))


class MeView(APIView):
    def get_throttles(self):
        if self.request.method == 'DELETE':  # It asks for the password, so limit the guesses.
            return [throttles.CurrentPasswordThrottle()]
        return super().get_throttles()

    def get(self, request):
        return Response(me_data(request.user))

    def patch(self, request):
        with transaction.atomic():
            checked(ProfileSerializer, request, request.user.profile, partial=True).save()
        request.user.refresh_from_db()
        return Response(me_data(request.user))

    def delete(self, request):
        checked(CurrentPasswordSerializer, request)
        services.delete_account(request.user)
        return end_session(Response(status=204))


class PrivacyView(APIView):
    def patch(self, request):
        serializer = checked(PrivacySerializer, request, request.user.privacy, partial=True)
        serializer.save()
        return Response(serializer.data)


class ChangeEmailView(APIView):
    throttle_classes = [throttles.SendEmailThrottle]

    def post(self, request):
        data = checked(ChangeEmailSerializer, request).validated_data
        emails.send_confirm_link(request.user, new_email=data['email'])
        return Response({'detail': f"Open the link we sent to {data['email']} to switch to it."})


class ChangePasswordView(APIView):
    throttle_classes = [throttles.CurrentPasswordThrottle]

    def post(self, request):
        data = checked(ChangePasswordSerializer, request).validated_data
        request.user.set_password(data['password'])
        request.user.save(update_fields=['password'])  # This ends every open session...
        return start_session(Response({'detail': 'Your password is changed.'}), request.user)
        # ...so this device gets a new one.
