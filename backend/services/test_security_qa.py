"""Acceso cruzado a identificadores de solicitudes con cuentas ficticias."""
from django.urls import reverse
from rest_framework.test import APITestCase
from accounts.models import ProviderProfile,User
from catalog.models import Category,Commune
from services.models import ServiceRequest


class ServiceIdorSecurityTests(APITestCase):
    def setUp(self):
        self.customer=User.objects.create_user(username='qa-customer-a',email='qa-customer-a@example.test')
        self.provider=User.objects.create_user(username='qa-provider-a',email='qa-provider-a@example.test',role='PROVIDER')
        self.other_customer=User.objects.create_user(username='qa-customer-b',email='qa-customer-b@example.test')
        self.other_provider=User.objects.create_user(username='qa-provider-b',email='qa-provider-b@example.test',role='PROVIDER')
        self.category=Category.objects.first()
        self.commune=Commune.objects.first()
        ProviderProfile.objects.create(user=self.provider,display_name='Ficticio QA',verification_status='APPROVED')
        self.request=ServiceRequest.objects.create(client=self.customer,provider=self.provider,category=self.category,commune=self.commune,description='Servicio ficticio de prueba',address='Dirección ficticia')

    def test_other_accounts_cannot_read_identified_resources(self):
        routes=['request-detail','request-photos','work-evidence','billing-summary','materials','receipt','service-messages','service-dispute']
        for actor in (self.other_customer,self.other_provider):
            self.client.force_authenticate(actor)
            for route in routes:
                with self.subTest(actor=actor.role,route=route):
                    response=self.client.get(reverse(route,args=[self.request.pk]))
                    self.assertIn(response.status_code,(403,404),f'{route}: {response.status_code}')

    def test_unauthenticated_identified_resources_require_token(self):
        self.client.force_authenticate(user=None)
        for route in ('request-detail','request-photos','work-evidence','billing-summary','materials','receipt','service-messages'):
            with self.subTest(route=route):
                response=self.client.get(reverse(route,args=[self.request.pk]))
                self.assertEqual(response.status_code,401,f'{route}: {response.status_code}')
