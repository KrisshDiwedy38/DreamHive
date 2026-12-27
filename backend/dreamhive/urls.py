"""Everything the app uses is under /api. Each app lists its own paths in urls.py."""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path, re_path, register_converter

from common.dates import DateConverter
from common.errors import api_not_found

register_converter(DateConverter, 'date')

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/waitlist/', include('waitlist.urls')),
    path('api/', include('common.urls')),
    path('api/', include('accounts.urls')),
    path('api/', include('progress.urls')),
    path('api/', include('habits.urls')),
    path('api/', include('goals.urls')),
    path('api/', include('social.urls')),
    path('api/', include('boards.urls')),
    path('api/', include('planner.urls')),
    path('api/', include('journal.urls')),
    re_path(r'^api/', api_not_found),  # Last, so it only gets what nothing above matched.
    # Uploaded photos. Only does anything when DEBUG is on.
    *static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT),
]
