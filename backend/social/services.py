from django.core.files.storage import default_storage
from django.db import transaction

from accounts.models import Profile

from .models import Comment, Follow, Like, Post
from .notify import notify_follow, remove_follow_notice, update_like_notice


def delete_unused_photo(key):
    """Delete a photo's file, unless another post or the profile still shows it."""
    if key and not Post.objects.filter(photo=key).exists() and not Profile.objects.filter(
            photo=key).exists():
        default_storage.delete(key)


@transaction.atomic
def follow(follower, person):
    _, is_new = Follow.objects.get_or_create(follower=follower, following=person)
    if is_new:
        notify_follow(follower, person)


@transaction.atomic
def unfollow(follower, person):
    Follow.objects.filter(follower=follower, following=person).delete()
    remove_follow_notice(follower, person)


def recount(post_id):
    """Set both counts from the real rows. The lock makes two changes at once take turns."""
    post = Post.objects.select_for_update().filter(pk=post_id).first()
    if post:
        post.like_count = post.likes.count()
        post.comment_count = post.comments.count()
        post.save(update_fields=['like_count', 'comment_count'])


@transaction.atomic
def set_like(user, item, liked):
    """Like or unlike a post or a comment. Doing it twice changes nothing."""
    target = {item._meta.model_name: item}
    if liked:
        _, changed = Like.objects.get_or_create(user=user, **target)
        if changed:
            update_like_notice(item, new_liker=user)
    else:
        changed, _ = Like.objects.filter(user=user, **target).delete()
        if changed:
            update_like_notice(item)
    if changed and isinstance(item, Post):
        recount(item.pk)


def remove_social_traces(user):
    """Take back someone's likes before their account is deleted.

    Likes share a notification, and deleting the person would take the shared one with it.
    Returns a function to call after the deletion, to put the counts on posts right.
    """
    liked = list(Like.objects.filter(user=user).select_related('post__author', 'comment__author'))
    changed_posts = set(Comment.objects.filter(author=user).values_list('post_id', flat=True))
    for like in liked:
        item = like.post or like.comment
        like.delete()
        update_like_notice(item)
        if like.post_id:
            changed_posts.add(like.post_id)

    def fix_counts():
        for post_id in changed_posts:
            recount(post_id)

    return fix_counts
