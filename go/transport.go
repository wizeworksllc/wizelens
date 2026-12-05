package wizelens

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net"
	"net/http"
	"os"
	"strconv"
	"time"
)

// idempotencyHeader lets the cloud count a metric rollup once when a send is retried.
const idempotencyHeader = "Idempotency-Key"

// sharedTransport matches the OTLP exporters' own default: proxy from the environment, default TLS.
var sharedTransport = &http.Transport{
	Proxy:                 http.ProxyFromEnvironment,
	DialContext:           (&net.Dialer{Timeout: 30 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
	ForceAttemptHTTP2:     true,
	MaxIdleConns:          100,
	IdleConnTimeout:       90 * time.Second,
	TLSHandshakeTimeout:   10 * time.Second,
	ExpectContinueTimeout: 1 * time.Second,
}

// keyedTransport sets Idempotency-Key to the sha256 of the body when the request has none.
type keyedTransport struct{ next http.RoundTripper }

func (t keyedTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	if req.Header.Get(idempotencyHeader) != "" || req.Body == nil || req.Body == http.NoBody {
		return t.next.RoundTrip(req)
	}
	body, err := readBody(req)
	_ = req.Body.Close()
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(body)
	out := req.Clone(req.Context())
	out.Header.Set(idempotencyHeader, hex.EncodeToString(sum[:]))
	out.Body = io.NopCloser(bytes.NewReader(body))
	out.GetBody = func() (io.ReadCloser, error) { return io.NopCloser(bytes.NewReader(body)), nil }
	return t.next.RoundTrip(out)
}

// readBody reads a fresh copy from GetBody when it can, so the original body is not consumed.
func readBody(req *http.Request) ([]byte, error) {
	if req.GetBody == nil {
		return io.ReadAll(req.Body)
	}
	rc, err := req.GetBody()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	return io.ReadAll(rc)
}

// keyedClient is one signal's exporter client; nil when the user set TLS files, which a custom client would drop.
func keyedClient(signal string) *http.Client {
	p := "OTEL_EXPORTER_OTLP_"
	if !unset(p+"CERTIFICATE", p+"CLIENT_CERTIFICATE", p+"CLIENT_KEY",
		p+signal+"_CERTIFICATE", p+signal+"_CLIENT_CERTIFICATE", p+signal+"_CLIENT_KEY") {
		return nil
	}
	return &http.Client{Transport: keyedTransport{next: sharedTransport}, Timeout: exportTimeout(signal)}
}

// exportTimeout reads the OTLP timeout in milliseconds, as the exporter would; 10 s by default.
func exportTimeout(signal string) time.Duration {
	for _, name := range []string{"OTEL_EXPORTER_OTLP_" + signal + "_TIMEOUT", "OTEL_EXPORTER_OTLP_TIMEOUT"} {
		if ms, err := strconv.Atoi(os.Getenv(name)); err == nil && ms > 0 {
			return time.Duration(ms) * time.Millisecond
		}
	}
	return 10 * time.Second
}

// gzipByDefault is true unless the user chose a compression for this signal.
func gzipByDefault(signal string) bool {
	return unset("OTEL_EXPORTER_OTLP_COMPRESSION", "OTEL_EXPORTER_OTLP_"+signal+"_COMPRESSION")
}
