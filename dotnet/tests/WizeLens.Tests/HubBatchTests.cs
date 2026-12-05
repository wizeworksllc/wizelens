using System.IO.Compression;
using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Hosting.Internal;
using Microsoft.Extensions.Logging.Abstractions;
using WizeLens.Hub;
using WizeLens.Metrics;
using WizeLens.Model;
using WizeLens.Storage;

namespace WizeLens.Tests;

public class HubBatchTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 4, 0, 0, 0, TimeSpan.Zero);

    /// <summary>A hub that answers each call from <c>answer</c> (null = a timeout), and keeps what was sent.</summary>
    private sealed class FakeHub(Func<int, HttpResponseMessage?> answer) : HttpMessageHandler
    {
        public List<(string Key, bool Gzip, JsonElement Body)> Sent { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var body = await HubBody.ReadAsync(request, cancellationToken);
            Sent.Add((request.Headers.GetValues("Idempotency-Key").Single(), request.Content!.Headers.ContentEncoding.Contains("gzip"), body));
            return answer(Sent.Count) ?? throw new TaskCanceledException("timed out");
        }
    }

    private sealed class Clock
    {
        public DateTimeOffset Now { get; set; } = T0;
    }

    private static HubExporter Exporter(FakeHub hub, Clock clock)
    {
        var options = new WizeLensOptions { Endpoint = "http://hub", ReportPackages = false, SendHandler = hub, IsEnabled = true };
        var env = new HostingEnvironment { EnvironmentName = "Test" };
        var exporter = new HubExporter(new TraceStore(100), new MetricStore(TimeSpan.FromHours(1), 100), options, env, NullLogger<HubExporter>.Instance) { Now = () => clock.Now };
        exporter.Connect();
        return exporter;
    }

    private static HubItem SpanItem(string spanId, string pad = "")
    {
        var span = new Span { TraceId = new string('a', 32), SpanId = spanId };
        if (pad.Length > 0) span.Attributes["pad"] = pad;
        return new HubItem(span.TraceId, span, null, null);
    }

    private static HttpResponseMessage Status(int status, string? retryAfter = null)
    {
        var response = new HttpResponseMessage((HttpStatusCode)status);
        if (retryAfter is not null) response.Headers.TryAddWithoutValidation("Retry-After", retryAfter);
        return response;
    }

    private static string[] SpanIds(JsonElement body) => [.. body.GetProperty("spans").EnumerateArray().Select(s => s.GetProperty("spanId").GetString()!)];

    [Fact]
    public async Task Resends_a_failed_batch_whole_with_the_same_key_and_keeps_new_items_for_the_next()
    {
        var hub = new FakeHub(n => Status(n == 1 ? 503 : 204));
        var clock = new Clock();
        var e = Exporter(hub, clock);
        e.Add(SpanItem(new string('1', 16)));
        await e.TickAsync(CancellationToken.None);
        e.Add(SpanItem(new string('2', 16)));
        clock.Now = T0.AddSeconds(60);
        await e.TickAsync(CancellationToken.None);
        Assert.True(hub.Sent[0].Gzip);
        Assert.Equal(hub.Sent[0].Key, hub.Sent[1].Key);
        Assert.Equal([new string('1', 16)], SpanIds(hub.Sent[1].Body));
        await e.TickAsync(CancellationToken.None);
        Assert.NotEqual(hub.Sent[0].Key, hub.Sent[2].Key);
        Assert.Equal([new string('2', 16)], SpanIds(hub.Sent[2].Body));
    }

    [Fact]
    public async Task Waits_as_long_as_Retry_After_asks()
    {
        var hub = new FakeHub(n => n == 1 ? Status(503, "7") : Status(204));
        var clock = new Clock();
        var e = Exporter(hub, clock);
        e.Add(SpanItem(new string('1', 16)));
        await e.TickAsync(CancellationToken.None);
        clock.Now = T0.AddSeconds(6.9);
        await e.TickAsync(CancellationToken.None);
        Assert.Single(hub.Sent);
        clock.Now = T0.AddSeconds(7);
        await e.TickAsync(CancellationToken.None);
        Assert.Equal(2, hub.Sent.Count);
    }

    [Fact]
    public async Task Splits_a_batch_that_timed_out_twice_and_sends_the_halves_with_new_keys()
    {
        var hub = new FakeHub(n => n <= 2 ? null : Status(204));
        var clock = new Clock();
        var e = Exporter(hub, clock);
        for (var i = 0; i < 4; i++) e.Add(SpanItem(new string((char)('0' + i), 16)));
        for (var t = 1; t <= 4; t++)
        {
            clock.Now = T0.AddMinutes(t);
            await e.TickAsync(CancellationToken.None);
        }
        Assert.Equal([4, 4, 2, 2], hub.Sent.Select(s => SpanIds(s.Body).Length));
        Assert.Equal(3, hub.Sent.Select(s => s.Key).Distinct().Count());
        Assert.Equal(0, e.Queued);
    }

    [Fact]
    public async Task Drops_a_batch_the_hub_refuses_as_malformed_and_goes_on()
    {
        var e = Exporter(new FakeHub(n => Status(n == 1 ? 400 : 204)), new Clock());
        e.Add(SpanItem(new string('1', 16)));
        await e.TickAsync(CancellationToken.None);
        Assert.Equal(0, e.Queued);
        Assert.Equal(1, e.Dropped);
    }

    [Fact]
    public void Keeps_each_batch_under_the_byte_cap_and_still_sends_one_larger_item_alone()
    {
        var sender = new HubSenderInfo("api", null, "1.0.0", null, "test", "Test", "host", null, 0);
        var queue = new HubQueue(100);
        for (var i = 1; i <= 3; i++) queue.Add(SpanItem(new string((char)('0' + i), 16), new string('x', 400_000)));
        var first = HubPending.Build(queue, sender, 1000);
        Assert.Equal(2, first.Items.Count);
        Assert.Equal(1, queue.Count);
        Assert.True(Gunzip(first.Body).Length <= HubPending.MaxBytes);
        var big = new HubQueue(100);
        big.Add(SpanItem(new string('4', 16), new string('x', HubPending.MaxBytes)));
        Assert.Single(HubPending.Build(big, sender, 1000).Items);
    }

    [Fact]
    public void Reads_Retry_After_as_seconds_or_a_date_capped_at_an_hour()
    {
        Assert.Equal(5, HubPending.RetryAfterSeconds("5", T0));
        Assert.Equal(30, HubPending.RetryAfterSeconds(T0.AddSeconds(30).ToString("r"), T0));
        Assert.Equal(3600, HubPending.RetryAfterSeconds("99999", T0));
        Assert.Null(HubPending.RetryAfterSeconds((string?)null, T0));
        Assert.Null(HubPending.RetryAfterSeconds("soon", T0));
    }

    private static byte[] Gunzip(byte[] body)
    {
        using var output = new MemoryStream();
        using (var gzip = new GZipStream(new MemoryStream(body), CompressionMode.Decompress)) gzip.CopyTo(output);
        return output.ToArray();
    }
}
