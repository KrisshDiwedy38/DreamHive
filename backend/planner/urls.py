from django.urls import path

from . import views

urlpatterns = [
    path('calendar', views.CalendarView.as_view()),
    path('events', views.EventsView.as_view()),
    path('events/<int:pk>', views.EventView.as_view()),
]
