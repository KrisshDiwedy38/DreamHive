from rest_framework.exceptions import APIException, NotFound
from rest_framework.parsers import BaseParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .auth import enforce_csrf
from .throttles import UploadLinkThrottle, UploadThrottle
from .uploads import MAX_BYTES, BadPhoto, create_upload, key_from_token, photo_url, save_photo


class PublicWriteView(APIView):
    """Base for sign up, log in and similar: open to visitors, but CSRF is still checked.

    It ignores the access cookie, so an expired one can't block someone from logging in.
    """

    authentication_classes = []
    permission_classes = [AllowAny]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        enforce_csrf(request)


class PhotoRefused(APIException):
    status_code = 400


class RawFileParser(BaseParser):
    """Reads the body as plain bytes and stops just past the limit."""

    media_type = '*/*'

    def parse(self, stream, media_type=None, parser_context=None):
        return stream.read(MAX_BYTES + 1)


class UploadsView(APIView):
    throttle_classes = [UploadLinkThrottle]

    def post(self, request):
        return Response(create_upload(request.user), status=201)


class UploadView(APIView):
    parser_classes = [RawFileParser]
    throttle_classes = [UploadThrottle]

    def put(self, request, token):
        key = key_from_token(request.user, token)
        if key is None:
            raise NotFound()
        content = request.data
        if not isinstance(content, bytes) or not content:
            raise PhotoRefused('Use a JPG, PNG or WebP photo.')
        if len(content) > MAX_BYTES:
            raise PhotoRefused('That photo is over 5 MB. Try a smaller one.')
        try:
            save_photo(key, content)
        except BadPhoto as error:
            raise PhotoRefused(str(error))
        return Response({'key': key, 'url': photo_url(key)})
