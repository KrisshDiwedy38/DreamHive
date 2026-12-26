from django.urls import path

from . import views

urlpatterns = [
    path('uploads', views.UploadsView.as_view()),
    path('uploads/<str:token>', views.UploadView.as_view()),
]
