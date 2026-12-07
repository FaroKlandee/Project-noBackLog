using System.Text.Json;
using System.Text.Json.Serialization;

namespace NoBacklog.Api.Json;

/*
 * Opts one property out of TrimmingStringConverter: put
 * [JsonConverter(typeof(UntrimmedStringConverter))] on it, and a property-level
 * converter wins over the global one in Program.cs.
 *
 * Used for passwords, where leading and trailing spaces are part of the secret.
 */
public sealed class UntrimmedStringConverter : JsonConverter<string>
{
    public override string? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        => reader.GetString();

    public override void Write(Utf8JsonWriter writer, string value, JsonSerializerOptions options)
        => writer.WriteStringValue(value);
}
