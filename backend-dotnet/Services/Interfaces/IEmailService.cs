namespace NoBacklog.Api.Services.Interfaces;

public interface IEmailService
{
    /* The frontend's address without a trailing slash, for building links. */
    string LinkBaseUrl { get; }

    /* Sends a plain-text email. */
    Task SendAsync(string to, string subject, string body);
}
