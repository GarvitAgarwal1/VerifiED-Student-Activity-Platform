import socket
import threading
from urllib.parse import urlparse
from celery import Celery
from app.core.config import settings

celery_app = Celery(
    "worker",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND
)

celery_app.conf.update(
    task_routes={"app.tasks.*": "main-queue"},
    broker_connection_retry_on_startup=False,
    broker_transport_options={
        "socket_connect_timeout": 0.2,
        "socket_timeout": 0.2,
    },
)


def is_celery_broker_available() -> bool:
    """Return True only if Celery is explicitly enabled and its broker is reachable within timeout."""
    if not settings.USE_CELERY:
        return False

    parsed = urlparse(settings.CELERY_BROKER_URL or "")
    host = parsed.hostname
    if not host:
        return False
    port = parsed.port or (6379 if parsed.scheme in ("redis", "rediss") else 5672)
    timeout = max(0.01, float(settings.CELERY_BROKER_CHECK_TIMEOUT))

    reachable = [False]

    def _probe():
        try:
            with socket.create_connection((host, port), timeout=timeout):
                reachable[0] = True
        except OSError:
            reachable[0] = False

    thread = threading.Thread(target=_probe, daemon=True)
    thread.start()
    thread.join(timeout=timeout)
    return reachable[0]
