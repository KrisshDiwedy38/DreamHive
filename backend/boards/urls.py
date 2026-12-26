from django.urls import path

from . import views

urlpatterns = [
    path('boards', views.BoardsView.as_view()),
    path('boards/<int:pk>', views.BoardView.as_view()),
    path('boards/<int:pk>/columns', views.BoardColumnsView.as_view()),
    path('columns/<int:pk>', views.ColumnView.as_view()),
    path('columns/<int:pk>/cards', views.ColumnCardsView.as_view()),
    path('cards/<int:pk>', views.CardView.as_view()),
    path('cards/<int:pk>/move', views.MoveCardView.as_view()),
]
