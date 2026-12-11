using System.Net;
using System.Net.Mail;
using Microsoft.Extensions.Options;
using NoBacklog.Api.Services.Interfaces;

namespace NoBacklog.Api.Services;

/*
 * Settings for outgoing email ("Email" config section). appsettings*.json is
 * gitignored, so the defaults here are what a fresh checkout runs with:
 * emails written to a local folder, links pointing at the Vite dev server.
 */
public class EmailOptions
{
    public const string SectionName = "Email";

    public string From { get; set; } = "noBacklog <no-reply@nobacklog.local>";

    /* Where emails go while Smtp:Host is empty; relative to the API's folder. Gitignored. */
    public string PickupDirectory { get; set; } = "emails";

    /* The frontend's address, for links in emails (password reset). */
    public string LinkBaseUrl { get; set; } = "http://localhost:5173";

    public SmtpSettings Smtp { get; set; } = new();

    public class SmtpSettings
    {
        /* Empty: write .eml files to PickupDirectory instead of sending. */
        public string? Host { get; set; }

        public int Port { get; set; } = 587;

        public bool EnableSsl { get; set; } = true;

        public string? Username { get; set; }

        public string? Password { get; set; }
    }
}

/*
 * Plain-text email through System.Net.Mail. With no SMTP host configured,
 * each message is written as an .eml file to the pickup folder (open it in
 * any mail app or text editor), so development needs no mail account. Set
 * Email:Smtp:Host (and credentials) at deployment to send for real.
 */
public class EmailService : IEmailService
{
    private readonly EmailOptions _options;
    private readonly string _pickupDirectory;
    private readonly ILogger<EmailService> _logger;

    public EmailService(IOptions<EmailOptions> options, IWebHostEnvironment environment, ILogger<EmailService> logger)
    {
        _options = options.Value;
        _pickupDirectory = Path.GetFullPath(Path.Combine(environment.ContentRootPath, _options.PickupDirectory));
        _logger = logger;
    }

    public string LinkBaseUrl => _options.LinkBaseUrl.TrimEnd('/');

    public async Task SendAsync(string to, string subject, string body)
    {
        using var message = new MailMessage(_options.From, to, subject, body);
        using var client = new SmtpClient();

        if (string.IsNullOrWhiteSpace(_options.Smtp.Host))
        {
            Directory.CreateDirectory(_pickupDirectory);
            client.DeliveryMethod = SmtpDeliveryMethod.SpecifiedPickupDirectory;
            client.PickupDirectoryLocation = _pickupDirectory;
        }
        else
        {
            client.Host = _options.Smtp.Host;
            client.Port = _options.Smtp.Port;
            client.EnableSsl = _options.Smtp.EnableSsl;
            if (!string.IsNullOrEmpty(_options.Smtp.Username))
                client.Credentials = new NetworkCredential(_options.Smtp.Username, _options.Smtp.Password);
        }

        await client.SendMailAsync(message);

        if (client.DeliveryMethod == SmtpDeliveryMethod.SpecifiedPickupDirectory)
            _logger.LogInformation("Email \"{Subject}\" written to {Directory}", subject, _pickupDirectory);
    }
}
