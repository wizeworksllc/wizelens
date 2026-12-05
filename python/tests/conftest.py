import pytest
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from wizelens import Settings

_EXPORTER = InMemorySpanExporter()
_PROVIDER = TracerProvider()
_PROVIDER.add_span_processor(SimpleSpanProcessor(_EXPORTER))
trace.set_tracer_provider(_PROVIDER)


@pytest.fixture
def spans():
    """Spans ended during the test, from the one global provider."""
    _EXPORTER.clear()
    yield _EXPORTER
    _EXPORTER.clear()


@pytest.fixture
def provider():
    return _PROVIDER


@pytest.fixture
def body_on():
    return Settings.from_env({"WIZELENS_CAPTURE_BODY": "true"})


class _Collector:
    """A local OTLP endpoint: records each POST and answers from `answers`, then 200."""

    def __init__(self):
        import threading
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

        got, answers = [], []

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):  # noqa: N802
                got.append((self.headers, self.rfile.read(int(self.headers["Content-Length"]))))
                status, headers = answers.pop(0) if answers else (200, {})
                self.send_response(status)
                for k, v in headers.items():
                    self.send_header(k, v)
                self.send_header("Content-Length", "0")
                self.end_headers()

            def log_message(self, *args):
                pass

        self.got, self.answers = got, answers
        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self._server.server_port}"
        threading.Thread(target=self._server.serve_forever, daemon=True).start()

    def close(self):
        self._server.shutdown()
        self._server.server_close()


@pytest.fixture
def collector():
    c = _Collector()
    yield c
    c.close()
