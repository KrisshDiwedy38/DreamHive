from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.validators import URLValidator
from django.db import models, transaction
from django.utils import timezone

from common.visibility import SimpleVisibility


class UserManager(BaseUserManager):
    @transaction.atomic
    def create_user(self, email, username, password=None, display_name='', **fields):
        user = self.model(email=email, username=username, **fields)
        user.set_password(password)
        user.save(using=self._db)
        self.add_profile(user, display_name)
        return user

    def create_superuser(self, email, username, password=None, **fields):
        fields.update(is_staff=True, is_superuser=True)
        fields.setdefault('email_confirmed_at', timezone.now())
        return self.create_user(email, username, password, **fields)

    def add_profile(self, user, display_name=''):
        """Every user has both of these.

        They're made here and not in a post_save signal, because signals also run while
        data is being loaded into a new database, and would create duplicates.
        """
        Profile.objects.create(user=user, display_name=display_name or user.username)
        PrivacySettings.objects.create(user=user)

    def get_by_natural_key(self, email):
        return self.get(email=email.lower())


class User(AbstractBaseUser, PermissionsMixin):
    email = models.EmailField(unique=True)
    username = models.CharField(max_length=20, unique=True)
    time_zone = models.CharField(max_length=64, default='UTC')
    email_confirmed_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(auto_now_add=True)

    objects = UserManager()

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['username']

    def save(self, *args, **kwargs):
        self.email = self.email.lower()
        self.username = self.username.lower()
        super().save(*args, **kwargs)

    def __str__(self):
        return self.username


class Profile(models.Model):
    class Theme(models.TextChoices):
        DEVICE = 'device', 'Device'
        LIGHT = 'light', 'Light'
        DARK = 'dark', 'Dark'

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    display_name = models.CharField(max_length=50)
    bio = models.CharField(max_length=160, blank=True)
    photo = models.CharField(max_length=100, blank=True)  # A key from common/uploads.py
    link = models.CharField(
        max_length=200, blank=True, validators=[URLValidator(schemes=['http', 'https'])],
    )
    theme = models.CharField(max_length=6, choices=Theme.choices, default=Theme.DEVICE)
    # Always the sum of this person's XpEvents. Only progress/services.py changes it.
    xp_total = models.PositiveIntegerField(default=0)
    onboarding_done = models.BooleanField(default=False)

    def __str__(self):
        return self.display_name


class PrivacySettings(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='privacy')
    goals = models.CharField(
        max_length=7, choices=SimpleVisibility.choices, default=SimpleVisibility.PUBLIC)
    habits = models.CharField(
        max_length=7, choices=SimpleVisibility.choices, default=SimpleVisibility.PUBLIC)
    calendar = models.CharField(
        max_length=7, choices=SimpleVisibility.choices, default=SimpleVisibility.ONLY_ME)
    todos = models.CharField(
        max_length=7, choices=SimpleVisibility.choices, default=SimpleVisibility.ONLY_ME)

    class Meta:
        verbose_name_plural = 'privacy settings'

    def __str__(self):
        return f'Privacy of {self.user}'
