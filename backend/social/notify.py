"""Creates and removes notifications. Nobody is ever told about their own action.

Every notification has a key, unique per person. Creating the same one again does nothing.
"""

from django.utils import timezone

from .models import Like, Notification

Type = Notification.Type


def _notify_once(recipient, key, **fields):
    Notification.objects.get_or_create(
        recipient=recipient, key=key, defaults={'created_at': timezone.now(), **fields})


def notify_streak(user, days, started_on):
    # With the first day in the key, a new streak can reach 7 again, but this one can't.
    _notify_once(user, f'streak:{started_on}:{days}', type=Type.STREAK, value=days)


def notify_milestone(user, milestone):
    _notify_once(user, f'milestone:{milestone.pk}', type=Type.MILESTONE, milestone=milestone)


def notify_follow(follower, followed):
    _notify_once(followed, f'follow:{follower.pk}', type=Type.FOLLOW, actor=follower)


def remove_follow_notice(follower, followed):
    Notification.objects.filter(recipient=followed, key=f'follow:{follower.pk}').delete()


def notify_comment(comment, answered):
    """`answered` is the comment this one answers, or None for a reply to the post."""
    recipient = answered.author if answered else comment.post.author
    if recipient.pk != comment.author_id:
        _notify_once(
            recipient, f'comment:{comment.pk}', type=Type.ANSWER if answered else Type.REPLY,
            actor=comment.author, post=comment.post, comment=comment)


def update_like_notice(item, new_liker=None):
    """All likes on one post or comment share one notification.

    Call it after adding a like (with the person) or removing one (without).
    """
    kind = item._meta.model_name  # 'post' or 'comment'
    notice = {'recipient': item.author, 'key': f'like:{kind}:{item.pk}'}

    if new_liker is not None:
        if new_liker.pk != item.author_id:
            Notification.objects.update_or_create(**notice, defaults={
                'type': Type.LIKE,
                'actor': new_liker,
                'post': item if kind == 'post' else item.post,
                'comment': item if kind == 'comment' else None,
                'created_at': timezone.now(),
                'read_at': None,
            })
        return

    newest = Like.objects.filter(**{kind: item}).exclude(user=item.author_id).order_by('-id').first()
    if newest is None:
        Notification.objects.filter(**notice).delete()
    else:
        Notification.objects.filter(**notice).update(actor=newest.user_id)
