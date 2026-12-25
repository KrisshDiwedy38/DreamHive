from django.urls import path

from . import views

urlpatterns = [
    path('u/<str:username>', views.PersonView.as_view()),
    path('u/<str:username>/habits', views.PersonHabitsView.as_view()),
    path('u/<str:username>/goals', views.PersonGoalsView.as_view()),
    path('u/<str:username>/posts', views.PersonPostsView.as_view()),
    path('u/<str:username>/events', views.PersonEventsView.as_view()),
    path('u/<str:username>/todos', views.PersonTodosView.as_view()),
    path('u/<str:username>/follow', views.FollowView.as_view()),
    path('u/<str:username>/followers', views.FollowersView.as_view()),
    path('u/<str:username>/following', views.FollowingView.as_view()),
    path('people/suggested', views.SuggestedView.as_view()),
    path('search', views.SearchView.as_view()),
    path('explore/goals', views.ExploreGoalsView.as_view()),
    path('feed', views.FeedView.as_view()),
    path('posts', views.PostsView.as_view()),
    path('posts/<int:pk>', views.PostView.as_view()),
    path('posts/<int:pk>/comments', views.PostCommentsView.as_view()),
    path('posts/<int:pk>/like', views.PostLikeView.as_view()),
    path('comments/<int:pk>', views.CommentView.as_view()),
    path('comments/<int:pk>/like', views.CommentLikeView.as_view()),
    path('notifications', views.NotificationsView.as_view()),
    path('notifications/unread-count', views.UnreadCountView.as_view()),
    path('notifications/read', views.ReadNotificationsView.as_view()),
]
