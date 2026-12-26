from django.urls import path

from . import views

urlpatterns = [
    path('goals', views.GoalsView.as_view()),
    path('goals/<int:pk>', views.GoalView.as_view()),
    path('goals/<int:pk>/milestones', views.GoalMilestonesView.as_view()),
    path('goals/<int:pk>/activity', views.GoalActivityView.as_view()),
    path('milestones/<int:pk>', views.MilestoneView.as_view()),
    path('todos', views.TodosView.as_view()),
    path('todos/<int:pk>', views.TodoView.as_view()),
]
