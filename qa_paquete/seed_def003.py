"""Solo para la instancia aislada compose.perf.yaml; nunca para la base de uso."""
from accounts.models import User, ProviderProfile
from rest_framework.authtoken.models import Token

assert User.objects.count() == 0, 'La base de QA debe estar vacía antes de sembrar.'
client = User.objects.create_user(username='qa_def003_client', email='client@example.test', password=None)
providers = [User(username=f'qa_def003_{i}', email=f'provider{i}@example.test', role='PROVIDER') for i in range(500)]
for provider in providers:
    provider.set_unusable_password()
User.objects.bulk_create(providers)
ids = dict(User.objects.filter(username__startswith='qa_def003_').values_list('username', 'id'))
ProviderProfile.objects.bulk_create([
    ProviderProfile(user_id=ids[f'qa_def003_{i}'], display_name=f'elect QA {i:03}',
                    description='Electricidad ficticia QA', is_active=True, is_verified=True,
                    verification_status='APPROVED', latitude=-33.4489, longitude=-70.6693,
                    map_visible=True)
    for i in range(500)
])
print('SEED_OK', ProviderProfile.objects.count())
Token.objects.create(user=client)
print('TOKEN_CREATED')
