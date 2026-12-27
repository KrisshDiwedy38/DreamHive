from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin
from django.contrib.auth.forms import AdminUserCreationForm, UserChangeForm
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from .models import PrivacySettings, Profile, User

# Simple JWT adds these pages by itself. They show working login tokens, so anyone in the
# admin could copy one and be that person.
admin.site.unregister(OutstandingToken)
admin.site.unregister(BlacklistedToken)


class NewUserForm(AdminUserCreationForm):
    class Meta:
        model = User
        fields = ('email', 'username')


class EditUserForm(UserChangeForm):
    class Meta:
        model = User
        fields = '__all__'


@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    add_form = NewUserForm
    form = EditUserForm
    list_display = ['email', 'username', 'email_confirmed_at', 'is_active', 'is_staff', 'date_joined']
    list_filter = ['is_active', 'is_staff']
    search_fields = ['email', 'username']
    ordering = ['-date_joined']
    readonly_fields = ['date_joined', 'last_login']
    fieldsets = [
        (None, {'fields': ['email', 'username', 'password']}),
        ('Details', {'fields': ['time_zone', 'email_confirmed_at', 'date_joined', 'last_login']}),
        ('Access', {'fields': [
            'is_active', 'is_staff', 'is_superuser', 'groups', 'user_permissions']}),
    ]
    add_fieldsets = [
        (None, {'fields': ['email', 'username', 'usable_password', 'password1', 'password2']}),
    ]

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        if not change:
            User.objects.add_profile(obj)


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ['user', 'display_name', 'xp_total', 'onboarding_done']
    search_fields = ['user__username', 'display_name']
    readonly_fields = ['user', 'xp_total']

    def has_add_permission(self, request):
        return False  # Made together with the user.


@admin.register(PrivacySettings)
class PrivacySettingsAdmin(admin.ModelAdmin):
    list_display = ['user', 'goals', 'habits', 'calendar', 'todos']
    search_fields = ['user__username']
    readonly_fields = ['user']

    def has_add_permission(self, request):
        return False
