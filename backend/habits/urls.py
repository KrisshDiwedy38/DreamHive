from django.urls import path

from . import views

urlpatterns = [
    path('habits', views.HabitsView.as_view()),
    path('habits/<int:pk>', views.HabitView.as_view()),
    path('habits/<int:pk>/logs/<date:day>', views.HabitLogView.as_view()),
]
