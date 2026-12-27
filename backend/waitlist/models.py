from django.db import models


class WaitlistEntry(models.Model):
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    email = models.EmailField(unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    # Set in the admin. While sign up is invite only, an empty date means "not yet".
    invited_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return self.email
