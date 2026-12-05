"""A requests Session that keys every export, so the cloud counts a resent batch once."""

from __future__ import annotations

import gzip
import hashlib
import zlib
from typing import Any, Optional

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

HEADER = "Idempotency-Key"
MAX_RETRY_AFTER_S = 30.0


def _decoded(body: bytes, encoding: Optional[str]) -> bytes:
    # OTel before 1.45 compresses again on each retry, and gzip stamps the time, so hash what was compressed.
    try:
        if encoding == "gzip":
            return gzip.decompress(body)
        if encoding == "deflate":
            return zlib.decompress(body)
    except (OSError, zlib.error):
        pass
    return body


def idempotency_key(body: bytes, encoding: Optional[str] = None) -> str:
    """sha256 hex of the export: the same batch sent again gets the same key."""
    return hashlib.sha256(_decoded(body, encoding)).hexdigest()


class KeyedSession(requests.Session):
    """Adds `Idempotency-Key` to each request that has a body. A key you set yourself wins."""

    def send(self, request: requests.PreparedRequest, **kwargs: Any) -> requests.Response:
        body = request.body
        if body is not None and HEADER not in request.headers:
            raw = body.encode("utf-8") if isinstance(body, str) else body
            if isinstance(raw, bytes):
                request.headers[HEADER] = idempotency_key(raw, request.headers.get("Content-Encoding"))
        return super().send(request, **kwargs)


class _RetryAfter(Retry):
    """One retry, only for 503 with Retry-After (the cloud is busy). A 429 quota answer is left to OTel."""

    RETRY_AFTER_STATUS_CODES = frozenset({503})

    def get_retry_after(self, response: Any) -> Optional[float]:
        seconds = super().get_retry_after(response)
        return None if seconds is None else min(seconds, MAX_RETRY_AFTER_S)


def mount_retry_after(session: requests.Session) -> requests.Session:
    """Wait as long as a 503 asks (at most 30 s), then send the same bytes once more."""
    retry = _RetryAfter(total=1, connect=0, read=False, redirect=0, other=0, status=1, allowed_methods=None, raise_on_status=False, backoff_factor=0)
    for prefix in ("http://", "https://"):
        session.mount(prefix, HTTPAdapter(max_retries=retry))
    return session
