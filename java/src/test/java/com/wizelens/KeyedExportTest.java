package com.wizelens;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import io.opentelemetry.api.metrics.LongCounter;
import io.opentelemetry.sdk.autoconfigure.AutoConfiguredOpenTelemetrySdk;
import io.opentelemetry.sdk.metrics.SdkMeterProvider;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Metric batches through the real OTLP/HTTP exporter to a local hub that is busy once. */
class KeyedExportTest {
  record Seen(String key, String encoding) {}

  private final List<Seen> seen = new CopyOnWriteArrayList<>();
  private final AtomicInteger busy = new AtomicInteger();
  private HttpServer hub;

  @BeforeEach
  void start() throws IOException {
    hub = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    hub.createContext("/v1/metrics", this::answer);
    hub.start();
  }

  @AfterEach
  void stop() {
    hub.stop(0);
  }

  private void answer(HttpExchange x) throws IOException {
    x.getRequestBody().readAllBytes();
    seen.add(new Seen(x.getRequestHeaders().getFirst(IdempotencyKeys.HEADER), x.getRequestHeaders().getFirst("Content-Encoding")));
    boolean refuse = busy.getAndDecrement() > 0;
    if (refuse) x.getResponseHeaders().add("Retry-After", "0");
    x.sendResponseHeaders(refuse ? 503 : 200, -1);
    x.close();
  }

  private AutoConfiguredOpenTelemetrySdk sdk(Map<String, String> extra) {
    String url = "http://127.0.0.1:" + hub.getAddress().getPort() + "/v1/metrics";
    return AutoConfiguredOpenTelemetrySdk.builder()
        .addPropertiesSupplier(() -> Map.of("otel.traces.exporter", "none", "otel.logs.exporter", "none",
            "otel.metric.export.interval", "600000", "otel.exporter.otlp.metrics.endpoint", url))
        .addPropertiesSupplier(() -> extra)
        .build();
  }

  private static void exportOnce(SdkMeterProvider meters) {
    meters.forceFlush().join(10, TimeUnit.SECONDS);
  }

  @Test
  void aRetryKeepsTheKeyAndTheNextBatchGetsANewOne() {
    busy.set(1);
    AutoConfiguredOpenTelemetrySdk sdk = sdk(Map.of());
    SdkMeterProvider meters = sdk.getOpenTelemetrySdk().getSdkMeterProvider();
    LongCounter orders = sdk.getOpenTelemetrySdk().getMeter("test").counterBuilder("orders").build();
    orders.add(1);
    exportOnce(meters);
    orders.add(1);
    exportOnce(meters);
    sdk.getOpenTelemetrySdk().close();

    assertEquals(4, seen.size(), "503, its retry, the next batch, and the flush at close");
    assertNotNull(seen.get(0).key());
    assertEquals(seen.get(0).key(), seen.get(1).key());
    assertNotEquals(seen.get(1).key(), seen.get(2).key());
    for (Seen s : seen) assertEquals("gzip", s.encoding());
  }

  @Test
  void aPerSignalCompressionSettingWins() {
    AutoConfiguredOpenTelemetrySdk sdk = sdk(Map.of("otel.exporter.otlp.metrics.compression", "none"));
    sdk.getOpenTelemetrySdk().getMeter("test").counterBuilder("orders").build().add(1);
    exportOnce(sdk.getOpenTelemetrySdk().getSdkMeterProvider());
    sdk.getOpenTelemetrySdk().close();

    assertNull(seen.get(0).encoding());
    assertNotNull(seen.get(0).key());
  }
}
