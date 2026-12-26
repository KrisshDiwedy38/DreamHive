"""Which posts someone can see, loaded with everything needed to show them."""

from django.db.models import BooleanField, Count, Exists, ExpressionWrapper, OuterRef, Prefetch, Q

from common.visibility import SimpleVisibility, visible_to

from .models import Comment, Follow, Like, Post


def visible_posts_filter(viewer, prefix=''):
    public = Q(**{f'{prefix}visibility': SimpleVisibility.PUBLIC})
    if viewer.is_authenticated:
        return public | Q(**{f'{prefix}author': viewer})
    return public


def posts_for(viewer):
    """Posts this person can see. `goal_visible` says if the goal under it may show too:
    a goal can go private after the post was made."""
    return Post.objects.filter(visible_posts_filter(viewer)).annotate(
        liked=Exists(Like.objects.filter(user=viewer.pk, post=OuterRef('pk'))),
        goal_visible=ExpressionWrapper(
            visible_to(viewer, 'goals', 'milestone__goal__'), output_field=BooleanField()),
    ).select_related('author__profile', 'milestone__goal').prefetch_related(
        'milestone__goal__milestones')


def following_feed(viewer):
    """Posts from people you follow, plus your own."""
    followed = Follow.objects.filter(follower=viewer).values('following')
    return posts_for(viewer).filter(Q(author__in=followed) | Q(author=viewer))


def everyone_feed(viewer):
    return posts_for(viewer).filter(visibility=SimpleVisibility.PUBLIC)


def comments_for(viewer):
    """Comments on posts this person can see."""
    return Comment.objects.filter(visible_posts_filter(viewer, 'post__')).annotate(
        like_count=Count('likes'),
        liked=Exists(Like.objects.filter(user=viewer.pk, comment=OuterRef('pk'))),
    ).select_related('author__profile', 'post')


def comments_with_answers(viewer):
    answers = Prefetch('answers', queryset=comments_for(viewer).order_by('id'))
    return comments_for(viewer).prefetch_related(answers)
