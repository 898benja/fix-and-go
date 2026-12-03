from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('accounts', '0007_providerprofile_cv_providerprofile_profession_and_more'),
    ]

    operations = [
        migrations.AddIndex(
            model_name='providerprofile',
            index=models.Index(fields=['is_active', 'verification_status', 'map_visible', 'latitude', 'longitude'], name='idx_provider_filter_geo'),
        ),
    ]
