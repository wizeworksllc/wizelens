using System.IO.Compression;
using System.Text.Json;

namespace WizeLens.Tests;

/// <summary>Reads a body sent to a fake hub: ingest batches are gzip, package reports are not.</summary>
internal static class HubBody
{
    public static async Task<JsonElement> ReadAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var bytes = await request.Content!.ReadAsByteArrayAsync(cancellationToken);
        if (request.Content.Headers.ContentEncoding.Contains("gzip"))
        {
            using var output = new MemoryStream();
            using (var gzip = new GZipStream(new MemoryStream(bytes), CompressionMode.Decompress)) await gzip.CopyToAsync(output, cancellationToken);
            bytes = output.ToArray();
        }
        return JsonDocument.Parse(bytes).RootElement.Clone();
    }
}
