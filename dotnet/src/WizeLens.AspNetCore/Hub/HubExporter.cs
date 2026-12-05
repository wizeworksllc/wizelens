using System.Diagnostics;
using System.Net.Http.Headers;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using WizeLens.Capture;
using WizeLens.Metrics;
using WizeLens.Storage;

namespace WizeLens.Hub;

/// <summary>Sends every new span, log, and remote to the hub in batches; a hub that is down never slows the app.</summary>
internal sealed class HubExporter : IHostedService, IDisposable
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(1);
    private static readonly TimeSpan Heartbeat = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan MaxBackoff = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan MinWait = TimeSpan.FromSeconds(1);

    /// <summary>Timeouts of one batch before it is split: a batch the hub cannot take in time would otherwise block every later one.</summary>
    private const int SplitAfterTimeouts = 2;

    private readonly TraceStore _store;
    private readonly MetricStore _metrics;
    private readonly WizeLensOptions _options;
    private readonly string _environment;
    private readonly ILogger<HubExporter> _logger;
    private readonly HubQueue _queue = new(20_000);
    private readonly SemaphoreSlim _sending = new(1, 1);
    private readonly string? _url;
    private HttpClient? _client;
    private CancellationTokenSource? _stopping;
    private Task? _loop;
    private DateTimeOffset _lastSent = DateTimeOffset.MinValue;
    private DateTimeOffset _retryAt = DateTimeOffset.MinValue;
    private int _failures;
    private string? _reason;

    /// <summary>The batch being sent, kept whole (same key) until the hub takes it.</summary>
    private HubPending? _pending;

    /// <summary>Items per batch: halved when a batch is split, doubled back after each success.</summary>
    private int _limit = HubPending.MaxItems;

    public HubExporter(TraceStore store, MetricStore metrics, WizeLensOptions options, IHostEnvironment environment, ILogger<HubExporter> logger)
    {
        _store = store;
        _metrics = metrics;
        _options = options;
        _environment = environment.EnvironmentName;
        _logger = logger;
        _url = options.IsEnabled ? options.NormalizedEndpoint : null;
        if (_url is null) return;
        _store.Changed += Add;
        _metrics.Changed += AddMetric;
    }

    /// <summary>For tests: the clock.</summary>
    internal Func<DateTimeOffset> Now { get; init; } = () => DateTimeOffset.UtcNow;

    internal void Add(HubItem item) => _queue.Add(item);

    private void AddMetric(MetricPoint point) => _queue.Add(new HubItem("", null, null, null, point));

    public int Queued => _queue.Count + (_pending?.Items.Count ?? 0);

    /// <summary>Items lost: trimmed from a full queue, or refused by the hub for good.</summary>
    internal long Dropped => _queue.Dropped;

    /// <summary>How sending goes, for the dashboard: waiting for the first batch, fine, or failing and why.</summary>
    public HubSendState SendState
    {
        get
        {
            long? last = _lastSent == DateTimeOffset.MinValue ? null : _lastSent.ToUnixTimeMilliseconds();
            if (_reason is not null) return new HubSendState("failing", _reason, last);
            return last is null ? new HubSendState("waiting") : new HubSendState("ok", null, last);
        }
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (!Connect()) return Task.CompletedTask;
        _stopping = new CancellationTokenSource();
        _loop = Task.Run(() => LoopAsync(_stopping.Token), CancellationToken.None);
        if (_options.ReportPackages) _ = Task.Run(() => PackageReport.SendAsync(_client!, _url!, HubSenderInfo.Of(_options, _environment, null), _stopping.Token), CancellationToken.None);
        return Task.CompletedTask;
    }

    /// <summary>Makes the HTTP client; false when sending is off.</summary>
    internal bool Connect()
    {
        if (_url is null) return false;
        _client = new HttpClient(_options.SendHandler ?? new SocketsHttpHandler(), disposeHandler: _options.SendHandler is null)
        {
            Timeout = TimeSpan.FromSeconds(5),
        };
        if (!string.IsNullOrEmpty(_options.Token)) _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", _options.Token);
        return true;
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        if (_stopping is null || _loop is null) return;
        await _stopping.CancelAsync().ConfigureAwait(false);
        try
        {
            await _loop.ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
        }
        // One last try, so the final requests reach the hub.
        _retryAt = DateTimeOffset.MinValue;
        if (Queued > 0) await TickAsync(cancellationToken).ConfigureAwait(false);
    }

    private async Task LoopAsync(CancellationToken stop)
    {
        // Calls to the hub are WizeLens's own work: never trace them.
        WizeLensContext.Suppressed = true;
        Activity.Current = null;
        while (!stop.IsCancellationRequested)
        {
            await TickAsync(stop).ConfigureAwait(false);
            await Task.Delay(Interval, stop).ConfigureAwait(false);
        }
    }

    /// <summary>Sends one batch when there is data, or a heartbeat when it is time. One send at a time.</summary>
    internal async Task TickAsync(CancellationToken cancellationToken)
    {
        await _sending.WaitAsync(CancellationToken.None).ConfigureAwait(false);
        try
        {
            await SendAsync(cancellationToken).ConfigureAwait(false);
        }
        finally
        {
            _sending.Release();
        }
    }

    private async Task SendAsync(CancellationToken cancellationToken)
    {
        var now = Now();
        if (_client is null || now < _retryAt) return;
        if (Queued == 0 && now - _lastSent < Heartbeat) return;
        var batch = _pending ??= HubPending.Build(_queue, Sender(), _limit);
        _queue.Held = batch.Items.Count;
        var (status, retryAfterS) = await PostAsync(batch, cancellationToken).ConfigureAwait(false);
        if (status is >= 200 and < 300)
        {
            Release();
            _limit = Math.Min(HubPending.MaxItems, _limit * 2);
            Succeeded(now);
            return;
        }
        Settle(batch, status);
        Failed(now, status, retryAfterS);
    }

    private HubSenderInfo Sender() => HubSenderInfo.Of(_options, _environment, _options.ServesDashboard ? _store.SelfEndpoint : null);

    /// <summary>The hub's status code (0 when it could not be reached in time) and how long it asked to wait.</summary>
    private async Task<(int Status, int? RetryAfterS)> PostAsync(HubPending batch, CancellationToken cancellationToken)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, $"{_url}/_wizelens/api/ingest") { Content = batch.Content() };
            request.Headers.Add("Idempotency-Key", batch.Key);
            using var response = await _client!.SendAsync(request, cancellationToken).ConfigureAwait(false);
            return ((int)response.StatusCode, HubPending.RetryAfterSeconds(response.Headers.RetryAfter, Now()));
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            return (0, null);
        }
    }

    /// <summary>After a failed send: keep the batch to resend with its key, split it when it keeps timing out or is too large, or drop what the hub can never take.</summary>
    private void Settle(HubPending batch, int status)
    {
        var items = batch.Items.Count;
        if (status == 0) batch.Timeouts++;
        if ((status == 413 || batch.Timeouts >= SplitAfterTimeouts) && items > 1)
        {
            Release();
            _limit = Math.Max(1, (Math.Min(_limit, items) + 1) / 2);
            _queue.PutBack(batch.Items);
        }
        else if (status is 400 or 413)
        {
            Release();
            _queue.Drop(items);
        }
    }

    private void Release()
    {
        _pending = null;
        _queue.Held = 0;
    }

    private void Succeeded(DateTimeOffset now)
    {
        if (_failures > 0) _logger.LogInformation("WizeLens is connected to the hub at {Hub} again.", _url);
        _failures = 0;
        _reason = null;
        _lastSent = now;
    }

    private void Failed(DateTimeOffset now, int status, int? retryAfterS)
    {
        _reason = HubSendState.ReasonOf(status, _url!, !string.IsNullOrEmpty(_options.Token));
        if (_failures++ == 0) _logger.LogWarning("WizeLens: {Reason} Traces stay in this app, and sending will retry.", _reason);
        // The hub's Retry-After wins: it knows when it can take the batch.
        var backoff = TimeSpan.FromSeconds(Math.Pow(2, Math.Min(_failures, 5)));
        var wait = retryAfterS is { } s ? TimeSpan.FromSeconds(s) : backoff < MaxBackoff ? backoff : MaxBackoff;
        _retryAt = now + (wait < MinWait ? MinWait : wait);
    }

    public void Dispose()
    {
        _store.Changed -= Add;
        _metrics.Changed -= AddMetric;
        _stopping?.Dispose();
        _client?.Dispose();
        _sending.Dispose();
    }
}
