from django.contrib import admin
from django.utils import timezone

from .models import WaitlistEntry


@admin.register(WaitlistEntry)
class WaitlistEntryAdmin(admin.ModelAdmin):
    list_display = ['email', 'first_name', 'last_name', 'created_at', 'invited_at']
    ordering = ['-created_at']
    actions = ['invite']

    @admin.action(description='Let the selected people sign up', permissions=['change'])
    def invite(self, request, queryset):
        count = queryset.filter(invited_at=None).update(invited_at=timezone.now())
        self.message_user(request, f'{count} more can sign up now. No email was sent.')
