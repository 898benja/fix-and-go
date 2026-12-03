"""Pruebas aisladas de entradas hostiles sobre búsqueda autenticada."""
from django.urls import reverse
from rest_framework.test import APITestCase
from accounts.models import ProviderProfile, User


class ProviderSearchSecurityTests(APITestCase):
    def setUp(self):
        self.user=User.objects.create_user(username='qa-client',email='qa-client@example.test',password='qa-test-password')
        provider=User.objects.create_user(username='qa-provider',email='qa-provider@example.test',role=User.Role.PROVIDER,password='qa-test-password')
        self.profile=ProviderProfile.objects.create(user=provider,display_name='Electricista QA',description='Servicio ficticio',is_active=True,verification_status='APPROVED')

    def test_sql_payloads_are_treated_as_search_text(self):
        self.client.force_authenticate(self.user)
        for payload in ["' OR 1=1 --", "'; DROP TABLE accounts_user; --"]:
            with self.subTest(payload=payload):
                response=self.client.get(reverse('provider-list'),{'search':payload})
                self.assertEqual(response.status_code,200)
                self.assertEqual(response.data['count'],0)
        self.assertTrue(User.objects.filter(pk=self.user.pk).exists())

    def test_sql_payloads_in_filters_do_not_expand_results(self):
        self.client.force_authenticate(self.user)
        for key in ('category','commune'):
            with self.subTest(filter=key):
                response=self.client.get(reverse('provider-list'),{key:"' OR 1=1 --"})
                self.assertEqual(response.status_code,200)
                self.assertEqual(response.data['count'],0)
        self.assertTrue(ProviderProfile.objects.filter(pk=self.profile.pk).exists())

    def test_xss_text_is_returned_as_data_without_server_execution(self):
        payload='<script>window.qaXss=1</script>'
        self.profile.display_name=payload
        self.profile.description=payload
        self.profile.save(update_fields=['display_name','description'])
        self.client.force_authenticate(self.user)
        response=self.client.get(reverse('provider-detail',args=[self.profile.pk]))
        self.assertEqual(response.status_code,200)
        self.assertEqual(response.data['display_name'],payload)
        self.assertEqual(response.data['description'],payload)
        self.assertNotIn('password',str(response.data).lower())

    def test_search_requires_token_and_does_not_expose_private_data(self):
        self.assertEqual(self.client.get(reverse('provider-list')).status_code,401)
        self.client.force_authenticate(self.user)
        response=self.client.get(reverse('provider-list'),{'search':'Electricista'})
        self.assertEqual(response.status_code,200)
        self.assertEqual(response.data['count'],1)
        body=str(response.data)
        self.assertNotIn('qa-test-password',body)
        self.assertNotIn('qa-provider@example.test',body)
