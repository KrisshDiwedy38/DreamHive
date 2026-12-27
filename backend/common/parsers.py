import json

from rest_framework.exceptions import ParseError
from rest_framework.parsers import JSONParser


class SafeJSONParser(JSONParser):
    """Answers two kinds of broken JSON with a 400, where they would crash later on."""

    def parse(self, stream, media_type=None, parser_context=None):
        try:
            data = super().parse(stream, media_type, parser_context)
            # JSON can hold half an emoji, which can't be saved or sent as text. Writing the
            # data out as text once finds it, wherever it is.
            json.dumps(data, ensure_ascii=False).encode()
        except (RecursionError, UnicodeEncodeError) as error:  # Nested too deep, or half an emoji.
            raise ParseError("We couldn't read that.") from error
        return data
