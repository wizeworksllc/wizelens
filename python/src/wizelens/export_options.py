"""Keyword arguments for the OTLP/HTTP exporters: gzip and a keyed session, unless you configured your own."""

from __future__ import annotations

import os
from importlib.metadata import PackageNotFoundError, version
from typing import Any, Dict, Mapping, Optional

from .keyed_session import KeyedSession, mount_retry_after

_EXPORTER_DIST = "opentelemetry-exporter-otlp-proto-http"


def _set(env: Mapping[str, str], name: str) -> bool:
    return bool(env.get(name, "").strip())


def _own_compression(signal: str, env: Mapping[str, str]) -> bool:
    return _set(env, "OTEL_EXPORTER_OTLP_COMPRESSION") or _set(env, f"OTEL_EXPORTER_OTLP_{signal}_COMPRESSION")


def _own_session(signal: str, env: Mapping[str, str]) -> bool:
    return _set(env, "OTEL_PYTHON_EXPORTER_OTLP_HTTP_CREDENTIAL_PROVIDER") or _set(env, f"OTEL_PYTHON_EXPORTER_OTLP_HTTP_{signal}_CREDENTIAL_PROVIDER")


def exporter_honours_retry_after(installed: Optional[str] = None) -> bool:
    """OTel's HTTP exporters wait for Retry-After from 1.45 on."""
    try:
        text = installed or version(_EXPORTER_DIST)
        major, minor = (int(part) for part in text.split(".")[:2])
    except (PackageNotFoundError, ValueError):
        return True
    return (major, minor) >= (1, 45)


def keyed_session() -> KeyedSession:
    session = KeyedSession()
    return session if exporter_honours_retry_after() else mount_retry_after(session)


def export_options(signal: str, env: Optional[Mapping[str, str]] = None) -> Dict[str, Any]:
    """signal is TRACES, LOGS, or METRICS."""
    from opentelemetry.exporter.otlp.proto.http import Compression

    e = os.environ if env is None else env
    out: Dict[str, Any] = {}
    if not _own_compression(signal, e):
        out["compression"] = Compression.Gzip
    if not _own_session(signal, e):
        out["session"] = keyed_session()
    return out
