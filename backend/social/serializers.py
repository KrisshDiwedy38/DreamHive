from django.db.models import Count, F, Q
from rest_framework import serializers

from common.fields import PhotoField
from common.visibility import is_public
from goals.models import Milestone

from .models import Comment, Notification, Post
from .people import person_card, person_data, week_strips


class PersonSerializer(serializers.BaseSerializer):
    def to_representation(self, user):
        return person_card(user)


class SearchResultsSerializer(serializers.ListSerializer):
    """Loads the 7-day strips for the whole page at once, not one person at a time."""

    def to_representation(self, people):
        strips = week_strips(people)
        return [{**person_card(person), 'week': strips[person.pk]} for person in people]


class SearchResultSerializer(serializers.BaseSerializer):
    class Meta:
        list_serializer_class = SearchResultsSerializer


class PostSerializer(serializers.ModelSerializer):
    """Reads rows from posts_for(), which adds `liked` and `goal_visible`."""

    author = serializers.SerializerMethodField()
    photo = PhotoField()
    liked = serializers.BooleanField(read_only=True)
    goal = serializers.SerializerMethodField()

    class Meta:
        model = Post
        fields = ['id', 'author', 'text', 'photo', 'goal', 'visibility', 'like_count',
                  'comment_count', 'liked', 'created_at']

    def get_author(self, post):
        return person_data(post.author)

    def get_goal(self, post):
        if not post.milestone or not post.goal_visible:
            return None
        goal = post.milestone.goal
        return {
            'id': goal.id,
            'title': goal.title,
            'milestone_id': post.milestone_id,
            'milestones': [
                {'id': m.id, 'title': m.title, 'done': m.done_at is not None}
                for m in goal.milestones.all()
            ],
        }


class PublicMilestoneField(serializers.PrimaryKeyRelatedField):
    """One of your own milestones, on a goal that is public right now."""

    default_error_messages = {
        'does_not_exist': 'Pick a milestone from one of your public goals.',
        'incorrect_type': 'Pick a milestone from one of your public goals.',
    }

    def get_queryset(self):
        return Milestone.objects.filter(
            is_public('goals', 'goal__'), goal__owner=self.context['request'].user)


class NewPostSerializer(serializers.ModelSerializer):
    photo = PhotoField()
    milestone = PublicMilestoneField(required=False, allow_null=True)
    mark_done = serializers.BooleanField(default=False)

    class Meta:
        model = Post
        fields = ['text', 'photo', 'milestone', 'visibility', 'mark_done']

    def validate(self, data):
        if data['mark_done'] and not data.get('milestone'):
            raise serializers.ValidationError({'milestone': 'Pick the milestone you finished.'})
        return data


class EditPostSerializer(serializers.ModelSerializer):
    class Meta:
        model = Post
        fields = ['text', 'visibility']


class AnswerSerializer(serializers.ModelSerializer):
    """Reads rows from comments_for(), which adds `liked` and `like_count`."""

    author = serializers.SerializerMethodField()
    liked = serializers.BooleanField(read_only=True)
    like_count = serializers.IntegerField(read_only=True)
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = Comment
        fields = ['id', 'author', 'parent', 'text', 'like_count', 'liked', 'can_delete', 'created_at']

    def get_author(self, comment):
        return person_data(comment.author)

    def get_can_delete(self, comment):
        return self.context['request'].user.pk in (comment.author_id, comment.post.author_id)


class CommentSerializer(AnswerSerializer):
    answers = AnswerSerializer(many=True, read_only=True)

    class Meta(AnswerSerializer.Meta):
        fields = [*AnswerSerializer.Meta.fields, 'answers']


class CommentTextSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=500)
    answer_to = serializers.IntegerField(required=False, allow_null=True)


def with_like_totals(notifications):
    """Counts likes live, without the person's own, for 'Priya N. and 6 others'."""
    return notifications.annotate(
        post_likes=Count(
            'post__likes', distinct=True, filter=~Q(post__likes__user=F('recipient'))),
        comment_likes=Count(
            'comment__likes', distinct=True, filter=~Q(comment__likes__user=F('recipient'))),
    )


class NotificationSerializer(serializers.BaseSerializer):
    def to_representation(self, notice):
        data = {
            'id': notice.id,
            'type': notice.type,
            'actor': person_data(notice.actor) if notice.actor else None,
            'read': notice.read_at is not None,
            'created_at': notice.created_at,
        }
        if notice.post:
            data['post'] = {'id': notice.post.id, 'text': notice.post.text}
        if notice.comment:
            data['comment'] = {'id': notice.comment.id, 'text': notice.comment.text}
        if notice.type == Notification.Type.LIKE:
            likes = notice.comment_likes if notice.comment else notice.post_likes
            data['others'] = max(likes - 1, 0)
        elif notice.type == Notification.Type.STREAK:
            data['days'] = notice.value
        elif notice.type == Notification.Type.MILESTONE:
            goal = notice.milestone.goal
            milestones = goal.milestones.all()
            data['milestone'] = {
                'title': notice.milestone.title,
                'goal_id': goal.id,
                'goal_title': goal.title,
                'done_count': sum(m.done_at is not None for m in milestones),
                'total_count': len(milestones),
            }
        return data
