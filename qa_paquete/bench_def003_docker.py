"""Medición reproducible de DEF-003 en compose.perf.yaml, sin datos personales."""
import concurrent.futures
import datetime
import json
import math
import os
import statistics
import sys
import time
import urllib.request
from pathlib import Path

token = os.environ['QA_BENCH_TOKEN']
url = 'http://127.0.0.1:18100/api/v1/providers/?search=elect&latitude=-33.4489&longitude=-70.6693&radius_km=10'
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

def request(_):
    started = time.perf_counter()
    try:
        req = urllib.request.Request(url, headers={'Authorization': 'Token ' + token})
        with opener.open(req, timeout=30) as response:
            body = json.load(response)
            return {'ms': (time.perf_counter() - started) * 1000,
                    'status': response.status, 'count': body.get('count')}
    except Exception as error:
        return {'ms': (time.perf_counter() - started) * 1000,
                'status': 0, 'error': type(error).__name__}

with concurrent.futures.ThreadPoolExecutor(max_workers=20) as pool:
    warmup = list(pool.map(request, range(10)))
    started = time.perf_counter()
    rows = list(pool.map(request, range(500)))
elapsed = time.perf_counter() - started
values = sorted(row['ms'] for row in rows)
p95 = values[math.ceil(.95 * len(values)) - 1]
errors = sum(row['status'] != 200 or row.get('count') != 500 for row in rows)
result = {
    'date': datetime.datetime.now().astimezone().isoformat(),
    'endpoint': 'GET /api/v1/providers/ con search y coordenadas',
    'environment': 'Docker Compose aislado, Gunicorn 4 workers, SQLite, 127.0.0.1:18100',
    'providers_active_approved': 500,
    'warmup_requests': 10, 'warmup_errors': sum(r['status'] != 200 for r in warmup),
    'measured_requests': 500, 'concurrency': 20,
    'http_200': sum(r['status'] == 200 for r in rows), 'errors': errors,
    'p50_ms': statistics.median(values), 'p95_ms': p95,
    'p99_ms': values[math.ceil(.99 * len(values)) - 1], 'max_ms': max(values),
    'elapsed_s': elapsed,
    'criterion': 'p95 < 2500 ms, 500/500 HTTP 200, count=500',
    'status': 'Aprobado' if errors == 0 and p95 < 2500 else 'Fallido',
    'error_types': sorted(set(r.get('error') for r in rows if r.get('error'))),
}
Path(__file__).with_name('DEF-003_Docker_Gunicorn_20261202.json').write_text(
    json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(result, ensure_ascii=False))
sys.exit(0 if result['status'] == 'Aprobado' else 1)
