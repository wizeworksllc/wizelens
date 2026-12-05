using System.IO.Compression;
using System.Net.Http.Headers;
using System.Text.Json;
using WizeLens.Web;

namespace WizeLens.Hub;

/// <summary>One batch to the hub: built once, then sent with the same Idempotency-Key until the hub takes it, so a resend counts once.</summary>
internal sealed class HubPending
{
    /// <summary>Most bytes of one batch before gzip: small batches finish well inside the timeout.</summary>
    public const int MaxBytes = 1_000_000;

    /// <summary>Most items in one batch.</summary>
    public const int MaxItems = 1000;

    /// <summary>Longest wait a Retry-After may ask for. A plan limit asks for an hour.</summary>
    private const int MaxRetryAfterS = 3600;

    public string Key { get; } = Guid.NewGuid().ToString();
    public required byte[] Body { get; init; }
    public required List<HubItem> Items { get; init; }
    public int Timeouts { get; set; }

    /// <summary>The next batch: up to <paramref name="limit"/> items, halved until its JSON fits MaxBytes. Takes them off the queue.</summary>
    public static HubPending Build(HubQueue queue, HubSenderInfo sender, int limit)
    {
        var items = queue.Take(Math.Max(1, limit));
        for (var n = items.Count; ; n = (n + 1) / 2)
        {
            var kept = n == items.Count ? items : items.GetRange(0, n);
            var json = JsonSerializer.SerializeToUtf8Bytes(HubBatch.From(sender, kept), WizeLensJson.Options);
            // One item larger than the cap still goes alone: the hub reads up to 16 MB.
            if (json.Length <= MaxBytes || n <= 1)
            {
                if (n < items.Count) queue.PutBack(items.GetRange(n, items.Count - n));
                return new HubPending { Body = Gzip(json), Items = kept };
            }
        }
    }

    /// <summary>The gzip JSON body, ready to post.</summary>
    public HttpContent Content()
    {
        var content = new ByteArrayContent(Body);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        content.Headers.ContentEncoding.Add("gzip");
        return content;
    }

    /// <summary>Seconds from a Retry-After header (seconds or an HTTP date), capped; null when absent or unreadable.</summary>
    public static int? RetryAfterSeconds(string? header, DateTimeOffset now) =>
        RetryConditionHeaderValue.TryParse(header, out var value) ? RetryAfterSeconds(value, now) : null;

    public static int? RetryAfterSeconds(RetryConditionHeaderValue? value, DateTimeOffset now)
    {
        var s = value?.Delta?.TotalSeconds ?? (value?.Date - now)?.TotalSeconds;
        return s is { } v ? (int)Math.Min(MaxRetryAfterS, Math.Max(0, Math.Ceiling(v))) : null;
    }

    private static byte[] Gzip(byte[] json)
    {
        using var output = new MemoryStream();
        using (var gzip = new GZipStream(output, CompressionLevel.Fastest)) gzip.Write(json);
        return output.ToArray();
    }
}
