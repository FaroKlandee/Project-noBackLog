using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Tests.Infrastructure;

/* Records emails instead of sending them; ApiFactory swaps it in for EmailService. */
public sealed class FakeEmailService : IEmailService
{
    public record Email(string To, string Subject, string Body);

    public List<Email> Sent { get; } = [];

    public bool Fail { get; set; }

    public string LinkBaseUrl => "http://frontend.test";

    public Task SendAsync(string to, string subject, string body)
    {
        if (Fail)
            throw new InvalidOperationException("SMTP is down.");

        lock (Sent) Sent.Add(new Email(to, subject, body));
        return Task.CompletedTask;
    }
}
