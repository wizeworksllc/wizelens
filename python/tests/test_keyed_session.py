import gzip
import hashlib
from types import SimpleNamespace

from wizelens.keyed_session import KeyedSession, _RetryAfter, idempotency_key, mount_retry_after


def _sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def test_key_is_the_sha256_of_the_body(collector):
    KeyedSession().post(collector.url, data=b"batch-1")
    headers, body = collector.got[0]
    assert headers["Idempotency-Key"] == _sha(b"batch-1") == _sha(body)


def test_a_resend_has_the_same_key_and_another_batch_does_not(collector):
    s = KeyedSession()
    for data in (b"batch-1", b"batch-1", b"batch-2"):
        s.post(collector.url, data=data)
    keys = [h["Idempotency-Key"] for h, _ in collector.got]
    assert keys[0] == keys[1] != keys[2]


def test_gzip_compressed_again_keeps_the_key():
    first, again = gzip.compress(b"batch", mtime=1), gzip.compress(b"batch", mtime=2)
    assert first != again
    assert idempotency_key(first, "gzip") == idempotency_key(again, "gzip") == _sha(b"batch")


def test_a_key_you_set_yourself_wins(collector):
    s = KeyedSession()
    s.post(collector.url, data=b"x", headers={"idempotency-key": "mine"})
    s.headers["Idempotency-Key"] = "session-wide"
    s.post(collector.url, data=b"x")
    assert [h["Idempotency-Key"] for h, _ in collector.got] == ["mine", "session-wide"]


def test_no_body_no_key(collector):
    KeyedSession().post(collector.url)
    assert "Idempotency-Key" not in collector.got[0][0]


def test_a_busy_503_is_sent_again_after_retry_after_with_the_same_key(collector):
    collector.answers.append((503, {"Retry-After": "0"}))
    res = mount_retry_after(KeyedSession()).post(collector.url, data=b"batch")
    assert res.status_code == 200
    assert [h["Idempotency-Key"] for h, _ in collector.got] == [_sha(b"batch")] * 2


def test_a_429_is_left_to_the_exporter(collector):
    collector.answers.append((429, {"Retry-After": "0"}))
    res = mount_retry_after(KeyedSession()).post(collector.url, data=b"batch")
    assert res.status_code == 429 and len(collector.got) == 1


def test_retry_after_waits_at_most_30_seconds():
    headers = {"Retry-After": "3600"}
    response = SimpleNamespace(headers=headers, getheader=headers.get)
    assert _RetryAfter(total=1).get_retry_after(response) == 30.0
