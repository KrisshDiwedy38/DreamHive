from django.core.management import call_command
from django.db import migrations


def create_table(apps, schema_editor):
    # Django's own command. It does nothing if the table is already there.
    call_command('createcachetable', 'django_cache', database=schema_editor.connection.alias)


class Migration(migrations.Migration):
    """The table behind CACHES in settings, where the rate limits count."""

    dependencies = [('accounts', '0001_initial')]

    operations = [
        migrations.RunPython(
            create_table,
            lambda apps, schema_editor: schema_editor.execute('DROP TABLE django_cache')),
    ]
