import gzip
import hashlib

from opentelemetry.exporter.otlp.proto.http import Compression
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor

from wizelens.export_options import export_options, exporter_honours_retry_after
from wizelens.keyed_session import KeyedSession


def _send_span(collector, **options):
    exporter = OTLPSpanExporter(endpoint=f"{collector.url}/v1/traces", **options)
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    provider.get_tracer("t").start_span("checkout").end()
    provider.shutdown()


def test_gzip_and_a_keyed_session_by_default():
    for signal in ("TRACES", "LOGS", "METRICS"):
        out = export_options(signal, {})
        assert out["compression"] == Compression.Gzip
        assert isinstance(out["session"], KeyedSession)


def test_your_compression_setting_wins():
    assert "compression" not in export_options("TRACES", {"OTEL_EXPORTER_OTLP_COMPRESSION": "none"})
    assert "compression" not in export_options("METRICS", {"OTEL_EXPORTER_OTLP_METRICS_COMPRESSION": "none"})
    assert "compression" in export_options("LOGS", {"OTEL_EXPORTER_OTLP_METRICS_COMPRESSION": "none"})


def test_your_credential_provider_session_wins():
    assert "session" not in export_options("LOGS", {"OTEL_PYTHON_EXPORTER_OTLP_HTTP_CREDENTIAL_PROVIDER": "mine"})
    assert "session" not in export_options("TRACES", {"OTEL_PYTHON_EXPORTER_OTLP_HTTP_TRACES_CREDENTIAL_PROVIDER": "mine"})


def test_spans_go_gzipped_and_keyed(collector, monkeypatch):
    monkeypatch.delenv("OTEL_EXPORTER_OTLP_COMPRESSION", raising=False)
    _send_span(collector, **export_options("TRACES"))
    headers, body = collector.got[0]
    assert headers["Content-Encoding"] == "gzip"
    assert headers["Idempotency-Key"] == hashlib.sha256(gzip.decompress(body)).hexdigest()


def test_spans_go_plain_when_the_env_says_none(collector, monkeypatch):
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_COMPRESSION", "none")
    _send_span(collector, **export_options("TRACES"))
    headers, body = collector.got[0]
    assert "Content-Encoding" not in headers
    assert headers["Idempotency-Key"] == hashlib.sha256(body).hexdigest()


def test_the_exporter_resends_a_busy_batch_with_the_same_key(collector):
    collector.answers.append((503, {"Retry-After": "0"}))
    _send_span(collector, **export_options("TRACES", {}))
    keys = [h["Idempotency-Key"] for h, _ in collector.got]
    assert len(keys) == 2 and keys[0] == keys[1]


def test_retry_after_is_ours_to_honour_only_before_otel_1_45():
    assert not exporter_honours_retry_after("1.30.0")
    assert not exporter_honours_retry_after("1.44.1")
    assert exporter_honours_retry_after("1.45.3")
