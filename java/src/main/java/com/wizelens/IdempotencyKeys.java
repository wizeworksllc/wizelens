package com.wizelens;

import io.opentelemetry.exporter.otlp.http.logs.OtlpHttpLogRecordExporter;
import io.opentelemetry.exporter.otlp.http.metrics.OtlpHttpMetricExporter;
import io.opentelemetry.exporter.otlp.http.trace.OtlpHttpSpanExporter;
import io.opentelemetry.sdk.autoconfigure.spi.AutoConfigurationCustomizer;
import io.opentelemetry.sdk.logs.export.LogRecordExporter;
import io.opentelemetry.sdk.metrics.export.MetricExporter;
import io.opentelemetry.sdk.trace.export.SpanExporter;
import java.util.Map;
import java.util.UUID;

/**
 * An {@code Idempotency-Key} on every OTLP/HTTP request, so the cloud counts a resent batch once.
 * The exporter reads the header supplier once per request, and its retries resend that request with the same key.
 */
final class IdempotencyKeys {
  static final String HEADER = "Idempotency-Key";
  private static final String PROBE = "io.opentelemetry.exporter.otlp.http.metrics.OtlpHttpMetricExporter";

  private IdempotencyKeys() {}

  /** Adds the key to the OTLP/HTTP exporters; does nothing when the OTLP exporter is not on the class path. */
  static void install(AutoConfigurationCustomizer customizer) {
    if (!otlpPresent()) return;
    customizer.addSpanExporterCustomizer((exporter, config) -> keyed(exporter));
    customizer.addMetricExporterCustomizer((exporter, config) -> keyed(exporter));
    customizer.addLogRecordExporterCustomizer((exporter, config) -> keyed(exporter));
  }

  static Map<String, String> next() {
    return Map.of(HEADER, UUID.randomUUID().toString());
  }

  // setHeaders replaces only a header supplier; autoconfigure's own headers (otel.exporter.otlp.headers) are constant.
  static SpanExporter keyed(SpanExporter e) {
    return e instanceof OtlpHttpSpanExporter http ? http.toBuilder().setHeaders(IdempotencyKeys::next).build() : e;
  }

  static MetricExporter keyed(MetricExporter e) {
    return e instanceof OtlpHttpMetricExporter http ? http.toBuilder().setHeaders(IdempotencyKeys::next).build() : e;
  }

  static LogRecordExporter keyed(LogRecordExporter e) {
    return e instanceof OtlpHttpLogRecordExporter http ? http.toBuilder().setHeaders(IdempotencyKeys::next).build() : e;
  }

  private static boolean otlpPresent() {
    try {
      Class.forName(PROBE, false, IdempotencyKeys.class.getClassLoader());
      return true;
    } catch (ClassNotFoundException | LinkageError e) {
      return false;
    }
  }
}
