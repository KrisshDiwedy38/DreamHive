from django.conf import settings
from django.db import models
from django.db.models import F, Q

from common.visibility import SimpleVisibility

USER = settings.AUTH_USER_MODEL


class Follow(models.Model):
    follower = models.ForeignKey(USER, on_delete=models.CASCADE, related_name='following_links')
    following = models.ForeignKey(USER, on_delete=models.CASCADE, related_name='follower_links')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['follower', 'following'], name='follow_once'),
            models.CheckConstraint(condition=~Q(follower=F('following')), name='no_self_follow'),
        ]


class Post(models.Model):
    author = models.ForeignKey(USER, on_delete=models.CASCADE, related_name='posts')
    text = models.CharField(max_length=1000)
    photo = models.CharField(max_length=100, blank=True)  # A key from common/uploads.py
    milestone = models.ForeignKey(
        'goals.Milestone', on_delete=models.SET_NULL, null=True, blank=True, related_name='posts')
    visibility = models.CharField(
        max_length=7, choices=SimpleVisibility.choices, default=SimpleVisibility.PUBLIC)
    # Recounted by social/services.py after every change, never added to by hand.
    like_count = models.PositiveIntegerField(default=0)
    comment_count = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['author', '-created_at'])]


class Comment(models.Model):
    """`parent` is empty for a reply to the post. Answers sit one level below a reply."""

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name='comments')
    author = models.ForeignKey(USER, on_delete=models.CASCADE, related_name='comments')
    parent = models.ForeignKey(
        'self', on_delete=models.CASCADE, null=True, blank=True, related_name='answers')
    text = models.CharField(max_length=500)
    created_at = models.DateTimeField(auto_now_add=True)


class Like(models.Model):
    """A like on a post or on a comment, never both."""

    user = models.ForeignKey(USER, on_delete=models.CASCADE, related_name='likes')
    post = models.ForeignKey(Post, on_delete=models.CASCADE, null=True, blank=True, related_name='likes')
    comment = models.ForeignKey(
        Comment, on_delete=models.CASCADE, null=True, blank=True, related_name='likes')

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(post__isnull=False, comment__isnull=True)
                | Q(post__isnull=True, comment__isnull=False),
                name='like_exactly_one_thing'),
            # Empty values never count as equal, so each of these ignores the other kind.
            models.UniqueConstraint(fields=['user', 'post'], name='like_post_once'),
            models.UniqueConstraint(fields=['user', 'comment'], name='like_comment_once'),
        ]


class Notification(models.Model):
    class Type(models.TextChoices):
        REPLY = 'reply'
        ANSWER = 'answer'
        FOLLOW = 'follow'
        LIKE = 'like'
        STREAK = 'streak'
        MILESTONE = 'milestone'

    recipient = models.ForeignKey(USER, on_delete=models.CASCADE, related_name='notifications')
    # Empty for streaks and milestones. For likes, the newest person who liked it.
    actor = models.ForeignKey(USER, on_delete=models.CASCADE, null=True, blank=True, related_name='+')
    type = models.CharField(max_length=9, choices=Type.choices)
    post = models.ForeignKey(Post, on_delete=models.CASCADE, null=True, blank=True, related_name='+')
    comment = models.ForeignKey(Comment, on_delete=models.CASCADE, null=True, blank=True, related_name='+')
    milestone = models.ForeignKey(
        'goals.Milestone', on_delete=models.CASCADE, null=True, blank=True, related_name='+')
    value = models.PositiveIntegerField(null=True, blank=True)  # The days in a streak.
    # Says what this is about ('like:post:7'), so the same thing never shows up twice.
    key = models.CharField(max_length=80)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField()  # Moves forward when a new like joins an old one.

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['recipient', 'key'], name='notify_once_per_key'),
        ]
        indexes = [models.Index(fields=['recipient', '-created_at'])]
