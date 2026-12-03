"""Control de abuso de login con datos ficticios y cache de prueba aislada."""
from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase


@override_settings(CACHES={'default':{'BACKEND':'django.core.cache.backends.locmem.LocMemCache'}})
class LoginThrottleSecurityTests(APITestCase):
    def test_eleventh_attempt_from_same_ip_is_throttled(self):
        cache.clear()
        url=reverse('login')
        for attempt in range(10):
            response=self.client.post(url,{'email':'nonexistent@example.test','password':'fictitious-invalid'},format='json',REMOTE_ADDR='192.0.2.10')
            self.assertNotEqual(response.status_code,429,attempt)
        response=self.client.post(url,{'email':'nonexistent@example.test','password':'fictitious-invalid'},format='json',REMOTE_ADDR='192.0.2.10')
        self.assertEqual(response.status_code,429)
