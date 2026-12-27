from django.db import transaction
from django.db.models import F, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response
from rest_framework.views import APIView

from common.dates import today_for
from common.pagination import paginate
from common.throttles import CommentThrottle, PostThrottle, ReactionThrottle, SearchThrottle
from common.visibility import SimpleVisibility, is_public
from goals.models import Goal
from goals.serializers import GoalSerializer, PublicTodoSerializer
from goals.services import current_todos, set_milestone_done
from habits.services import HabitHistory
from planner.serializers import EventSerializer
from planner.services import next_public_events
from progress.levels import level_for

from . import services
from .models import Comment, Post
from .notify import notify_comment
from .people import people_for, person_data, search_people, suggested_people
from .posts import (
    comments_for,
    comments_with_answers,
    everyone_feed,
    following_feed,
    posts_for,
    visible_posts_filter,
)
from .serializers import (
    CommentSerializer,
    CommentTextSerializer,
    EditPostSerializer,
    NewPostSerializer,
    NotificationSerializer,
    PersonSerializer,
    PostSerializer,
    SearchResultSerializer,
    with_like_totals,
)


# People and profiles


class ProfileView(APIView):
    """Base for everything under /u/{username}.

    These show what the public sees, even to the owner, so people can check their profile.
    """

    permission_classes = [AllowAny]

    def get_person(self, username):
        if '\x00' in username:  # Postgres refuses to even look for this character.
            raise Http404
        return get_object_or_404(
            people_for(self.request.user).select_related('privacy'), username=username.lower())


class PersonView(ProfileView):
    def get(self, request, username):
        person = self.get_person(username)
        return Response({
            **person_data(person),
            'bio': person.profile.bio,
            'link': person.profile.link,
            'level': level_for(person.profile.xp_total),
            'follower_count': person.follower_links.count(),
            'following_count': person.following_links.count(),
            'post_count': person.posts.filter(visibility=SimpleVisibility.PUBLIC).count(),
            'is_following': person.is_following,
            'is_me': person.pk == request.user.pk,
        })


class PersonHabitsView(ProfileView):
    def get(self, request, username):
        person = self.get_person(username)
        history = HabitHistory(person.habits.filter(is_public('habits')), today_for(person))
        return Response({
            'count': sum(habit.archived_on is None for habit in history.habits),
            'streak': history.streak,
            'days': history.cells(),
        })


class PersonGoalsView(ProfileView):
    def get(self, request, username):
        goals = self.get_person(username).goals.filter(is_public('goals'))
        goals = goals.order_by('completed_at', '-id').prefetch_related('milestones')
        goals = sorted(goals, key=lambda goal: goal.completed_at is not None)  # Active first.
        return Response(GoalSerializer(goals, many=True, context={'request': request}).data)


class PersonPostsView(ProfileView):
    def get(self, request, username):
        posts = everyone_feed(request.user).filter(author=self.get_person(username))
        return paginate(self, posts, PostSerializer)


class PersonEventsView(ProfileView):
    def get(self, request, username):
        events = next_public_events(self.get_person(username))
        return Response(EventSerializer(events, many=True, context={'request': request}).data)


class PersonTodosView(ProfileView):
    def get(self, request, username):
        person = self.get_person(username)
        if person.privacy.todos != SimpleVisibility.PUBLIC:
            return Response([])
        return Response(PublicTodoSerializer(current_todos(person), many=True).data)


class FollowView(ProfileView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ReactionThrottle]

    def put(self, request, username):
        person = self.get_person(username)
        if person.pk == request.user.pk:
            raise ValidationError("You can't follow yourself.")
        services.follow(request.user, person)
        return Response({'is_following': True, 'follower_count': person.follower_links.count()})

    def delete(self, request, username):
        person = self.get_person(username)
        services.unfollow(request.user, person)
        return Response({'is_following': False, 'follower_count': person.follower_links.count()})


class FollowersView(ProfileView):
    def get(self, request, username):
        person = self.get_person(username)
        people = people_for(request.user).filter(following_links__following=person).annotate(
            link_id=F('following_links__id'))
        return paginate(self, people, PersonSerializer, ordering='-link_id')


class FollowingView(ProfileView):
    def get(self, request, username):
        person = self.get_person(username)
        people = people_for(request.user).filter(follower_links__follower=person).annotate(
            link_id=F('follower_links__id'))
        return paginate(self, people, PersonSerializer, ordering='-link_id')


class SuggestedView(APIView):
    def get(self, request):
        return Response(PersonSerializer(suggested_people(request.user, 10), many=True).data)


class SearchView(APIView):
    throttle_classes = [SearchThrottle]

    def get(self, request):
        if request.query_params.get('type', 'people') != 'people':
            raise ValidationError('You can only search for people for now.')
        text = request.query_params.get('q', '').replace('\x00', '').strip()
        if len(text) < 2:
            raise ValidationError({'q': ['Type at least 2 characters.']})
        return paginate(
            self, search_people(request.user, text), SearchResultSerializer, ordering='sort_key')


class ExploreGoalsView(APIView):
    def get(self, request):
        goals = Goal.objects.filter(
            is_public('goals'), completed_at=None, owner__is_active=True,
        ).exclude(owner=request.user).select_related('owner__profile').prefetch_related(
            'milestones').order_by('-id')[:4]
        return Response([
            {**GoalSerializer(goal, context={'request': request}).data, 'owner': person_data(goal.owner)}
            for goal in goals
        ])


# Posts, replies and likes


class FeedView(APIView):
    def get(self, request):
        tab = request.query_params.get('tab', 'following')
        feeds = {'following': following_feed, 'everyone': everyone_feed}
        if tab not in feeds:
            raise ValidationError('Use tab=following or tab=everyone.')
        return paginate(self, feeds[tab](request.user), PostSerializer)


def require_confirmed_email(user):
    if user.email_confirmed_at is None:
        raise PermissionDenied('Confirm your email first. We sent you a link when you signed up.')


class PostsView(APIView):
    throttle_classes = [PostThrottle]

    def post(self, request):
        require_confirmed_email(request.user)
        serializer = NewPostSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        mark_done = data.pop('mark_done')
        with transaction.atomic():
            post = Post.objects.create(author=request.user, **data)
            reward = set_milestone_done(post.milestone, True) if mark_done else {}
        return Response({**post_data(request, post.pk), **reward}, status=201)


def post_data(request, pk):
    return PostSerializer(posts_for(request.user).get(pk=pk), context={'request': request}).data


class PostView(APIView):
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get(self, request, pk):
        post = get_object_or_404(posts_for(request.user), pk=pk)
        return Response(PostSerializer(post, context={'request': request}).data)

    def patch(self, request, pk):
        post = get_object_or_404(Post, author=request.user, pk=pk)
        serializer = EditPostSerializer(post, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        for field, value in serializer.validated_data.items():
            setattr(post, field, value)
        # Only these fields, so a like that lands at the same moment keeps its count.
        post.save(update_fields=list(serializer.validated_data))
        return Response(post_data(request, pk))

    def delete(self, request, pk):
        post = get_object_or_404(Post, author=request.user, pk=pk)
        post.delete()
        services.delete_unused_photo(post.photo)
        return Response(status=204)


class PostCommentsView(APIView):
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_throttles(self):
        return [CommentThrottle()] if self.request.method == 'POST' else []

    def get(self, request, pk):
        post = get_object_or_404(posts_for(request.user), pk=pk)
        replies = comments_with_answers(request.user).filter(post=post, parent=None)
        return paginate(self, replies, CommentSerializer, ordering='id')

    def post(self, request, pk):
        require_confirmed_email(request.user)
        serializer = CommentTextSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            post = get_object_or_404(posts_for(request.user), pk=pk)
            answered = None
            if serializer.validated_data.get('answer_to') is not None:
                answered = post.comments.select_related('author').filter(
                    pk=serializer.validated_data['answer_to']).first()
                if answered is None:
                    raise ValidationError({'answer_to': ['That reply is gone. Reload the page.']})
            comment = Comment.objects.create(
                post=post, author=request.user, text=serializer.validated_data['text'],
                # An answer to an answer goes under the same top reply.
                parent_id=(answered.parent_id or answered.pk) if answered else None)
            notify_comment(comment, answered)
            services.recount(post.pk)
        return Response(comment_data(request, comment.pk), status=201)


def comment_data(request, pk):
    comment = comments_with_answers(request.user).get(pk=pk)
    return CommentSerializer(comment, context={'request': request}).data


class CommentView(APIView):
    def patch(self, request, pk):
        comment = get_object_or_404(comments_for(request.user), author=request.user, pk=pk)
        serializer = CommentTextSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        Comment.objects.filter(pk=comment.pk).update(text=serializer.validated_data['text'])
        return Response(comment_data(request, pk))

    @transaction.atomic
    def delete(self, request, pk):
        """The post's author can delete any reply under it. Its answers go with it."""
        comment = get_object_or_404(
            comments_for(request.user).filter(Q(author=request.user) | Q(post__author=request.user)),
            pk=pk)
        Comment.objects.filter(pk=pk).delete()
        services.recount(comment.post_id)
        return Response(status=204)


class PostLikeView(APIView):
    throttle_classes = [ReactionThrottle]

    def put(self, request, pk):
        return self.set(pk, liked=True)

    def delete(self, request, pk):
        return self.set(pk, liked=False)

    def set(self, pk, liked):
        post = get_object_or_404(posts_for(self.request.user), pk=pk)
        services.set_like(self.request.user, post, liked)
        post.refresh_from_db(fields=['like_count'])
        return Response({'liked': liked, 'like_count': post.like_count})


class CommentLikeView(APIView):
    throttle_classes = [ReactionThrottle]

    def put(self, request, pk):
        return self.set(pk, liked=True)

    def delete(self, request, pk):
        return self.set(pk, liked=False)

    def set(self, pk, liked):
        comment = get_object_or_404(comments_for(self.request.user), pk=pk)
        services.set_like(self.request.user, comment, liked)
        return Response({'liked': liked, 'like_count': comment.likes.count()})


# Notifications


def visible_notifications(user):
    """Leaves out posts that went private after the notification was made."""
    return user.notifications.filter(Q(post=None) | visible_posts_filter(user, 'post__'))


class NotificationsView(APIView):
    def get(self, request):
        notices = with_like_totals(visible_notifications(request.user)).select_related(
            'actor__profile', 'post', 'comment', 'milestone__goal',
        ).prefetch_related('milestone__goal__milestones')
        return paginate(self, notices, NotificationSerializer, ordering='-created_at')


class UnreadCountView(APIView):
    def get(self, request):
        return Response({'count': visible_notifications(request.user).filter(read_at=None).count()})


class ReadSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.IntegerField(), required=False, max_length=200)
    all = serializers.BooleanField(default=False)


class ReadNotificationsView(APIView):
    def post(self, request):
        serializer = ReadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        unread = request.user.notifications.filter(read_at=None)
        if not serializer.validated_data['all']:
            unread = unread.filter(pk__in=serializer.validated_data.get('ids', []))
        unread.update(read_at=timezone.now())
        return Response({'count': visible_notifications(request.user).filter(read_at=None).count()})
