package wizelens

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	"go.opentelemetry.io/otel/log"
	"go.opentelemetry.io/otel/log/global"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
)

// seen is one request the test collector saw.
type seen struct {
	path, encoding, key, bodySum string
	at                           time.Time
}

// collector records every request and answers with the next status in its script (200 when empty).
type collector struct {
	mu       sync.Mutex
	got      []seen
	statuses []int
}

func (c *collector) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	sum := sha256.Sum256(body)
	c.mu.Lock()
	defer c.mu.Unlock()
	c.got = append(c.got, seen{r.URL.Path, r.Header.Get("Content-Encoding"), r.Header.Get(idempotencyHeader), hex.EncodeToString(sum[:]), time.Now()})
	if len(c.statuses) > 0 {
		status := c.statuses[0]
		c.statuses = c.statuses[1:]
		w.Header().Set("Retry-After", "1")
		w.WriteHeader(status)
	}
}

func (c *collector) all() []seen {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]seen(nil), c.got...)
}

func (c *collector) byPath() map[string]seen {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := map[string]seen{}
	for _, s := range c.got {
		out[s.path] = s
	}
	return out
}

// sendAll starts WizeLens against srv, sends a span, a log and metrics, then shuts down.
func sendAll(t *testing.T, srv *httptest.Server) {
	t.Helper()
	s := SettingsFrom(func(k string) string {
		return map[string]string{"WIZELENS_ENDPOINT": srv.URL, "WIZELENS_PACKAGES": "false"}[k]
	})
	stop, err := Start(context.Background(), WithService("test"), WithSettings(s))
	if err != nil {
		t.Fatal(err)
	}
	ctx, span := otel.Tracer("t").Start(context.Background(), "work")
	var rec log.Record
	rec.SetBody(attribute.StringValue("hello"))
	global.GetLoggerProvider().Logger("t").Emit(ctx, rec)
	span.End()
	if err := stop(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func TestEverySignalIsGzippedAndKeyedByItsBody(t *testing.T) {
	c := &collector{}
	srv := httptest.NewServer(c)
	defer srv.Close()
	sendAll(t, srv)
	got := c.byPath()
	for _, path := range []string{"/v1/traces", "/v1/logs", "/v1/metrics"} {
		s, ok := got[path]
		if !ok {
			t.Fatalf("nothing sent to %s (saw %v)", path, got)
		}
		if s.encoding != "gzip" {
			t.Errorf("%s: Content-Encoding %q, want gzip", path, s.encoding)
		}
		if s.key != s.bodySum {
			t.Errorf("%s: key %q is not the body's sha256 %q", path, s.key, s.bodySum)
		}
	}
}

func TestCompressionNoneTurnsGzipOff(t *testing.T) {
	t.Setenv("OTEL_EXPORTER_OTLP_COMPRESSION", "none")
	c := &collector{}
	srv := httptest.NewServer(c)
	defer srv.Close()
	sendAll(t, srv)
	s := c.byPath()["/v1/traces"]
	if s.encoding != "" || s.key != s.bodySum {
		t.Fatalf("encoding %q, key %q, body sha256 %q", s.encoding, s.key, s.bodySum)
	}
}

func TestTheSameBodyGetsTheSameKeyAndAUserKeyIsKept(t *testing.T) {
	c := &collector{}
	srv := httptest.NewServer(c)
	defer srv.Close()
	client := keyedClient("TRACES")
	post := func(body io.Reader, key string) {
		req, _ := http.NewRequest("POST", srv.URL+"/v1/traces", body)
		if key != "" {
			req.Header.Set(idempotencyHeader, key)
		}
		resp, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		_ = resp.Body.Close()
	}
	post(bytes.NewReader([]byte("batch")), "")
	post(io.NopCloser(strings.NewReader("batch")), "")
	post(bytes.NewReader([]byte("batch")), "mine")
	sum := sha256.Sum256([]byte("batch"))
	want := hex.EncodeToString(sum[:])
	got := c.all()
	if len(got) != 3 {
		t.Fatalf("sent %d, want 3", len(got))
	}
	if got[0].key != want || got[1].key != want || got[0].bodySum != want || got[1].bodySum != want {
		t.Fatalf("keys %q %q, bodies %q %q, want %q", got[0].key, got[1].key, got[0].bodySum, got[1].bodySum, want)
	}
	if got[2].key != "mine" {
		t.Fatalf("user key replaced with %q", got[2].key)
	}
}

func TestARetryAfter503ResendsTheSameKeyAndWaits(t *testing.T) {
	c := &collector{statuses: []int{http.StatusServiceUnavailable}}
	srv := httptest.NewServer(c)
	defer srv.Close()
	exp, err := otlptracehttp.New(context.Background(), otlptracehttp.WithEndpointURL(srv.URL+"/v1/traces"),
		otlptracehttp.WithHTTPClient(keyedClient("TRACES")), otlptracehttp.WithCompression(otlptracehttp.GzipCompression),
		otlptracehttp.WithRetry(otlptracehttp.RetryConfig{Enabled: true, InitialInterval: 10 * time.Millisecond, MaxInterval: 50 * time.Millisecond, MaxElapsedTime: 10 * time.Second}))
	if err != nil {
		t.Fatal(err)
	}
	tp := sdktrace.NewTracerProvider(sdktrace.WithSyncer(exp))
	_, span := tp.Tracer("t").Start(context.Background(), "work")
	span.End()
	_ = tp.Shutdown(context.Background())
	got := c.all()
	if len(got) != 2 {
		t.Fatalf("sent %d times, want 2", len(got))
	}
	first, second := got[0], got[1]
	if first.key == "" || first.key != second.key || first.bodySum != second.bodySum {
		t.Fatalf("retry changed the key or body: %+v %+v", first, second)
	}
	if wait := second.at.Sub(first.at); wait < time.Second {
		t.Fatalf("retried after %v, Retry-After said 1s", wait)
	}
}
