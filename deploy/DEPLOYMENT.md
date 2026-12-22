# Deploying noBacklog

The app ships as two container images and a Postgres database:

| Container | Built from | What it does |
| --- | --- | --- |
| `web` | `frontend/Dockerfile` | Caddy serving the built frontend, passing `/api` and `/health` to the API, and getting HTTPS certificates from Let's Encrypt automatically |
| `api` | `backend-dotnet/Dockerfile` | The ASP.NET Core API on port 8080, not exposed outside the stack |
| `db` | `postgres:18` | The database, in a volume |

Everything is served from **one origin** (your domain), so there's no CORS to configure and the session cookie stays same-site. `deploy/compose.yaml` runs all three on one machine. That's the simplest route, and it works on any Linux server or VM with Docker. The same images also run on container hosts (see [Other hosts](#other-hosts)).

## What you need

- A server with Docker and the Compose plugin, reachable on ports 80 and 443. 1 vCPU and 1–2 GB of RAM is plenty.
- A domain (or subdomain) with a DNS `A`/`AAAA` record pointing at the server.
- An SMTP account for password reset emails, from a provider such as Postmark, Mailgun, Amazon SES or your mail host. Without it the app works, but reset emails are only written to `/data/emails` inside the `api` container.

## First deployment

1. Copy the repository to the server, for example with `git clone`.
2. In `deploy/`, copy `.env.example` to `.env` and fill it in:
   - `SITE_ADDRESS`: your domain, such as `board.example.com`.
   - `PUBLIC_URL`: `https://` followed by that domain. It's used for links in emails.
   - `POSTGRES_PASSWORD`: a long random value (`openssl rand -hex 24`).
   - The `SMTP_*` values and `EMAIL_FROM` for your mail provider.
3. Start it:
   ```sh
   cd deploy
   docker compose up -d --build
   ```
   On its first start the API applies every database migration itself (`Database__MigrateOnStartup`). Caddy gets the certificate within a minute or so.
4. Check it: `https://your-domain/health` should answer `{"status":"healthy"}`.
5. **Create your account straight away.** The first account to register becomes the admin.
6. **Close sign-up:** go to **Settings → Sign-up**, choose **Invite only** (or **Nobody**), and save. Until you do, anyone who finds the site can create an account. Invite people from the same page.
7. Test a password reset on your own account, to make sure email arrives.

## Updating

```sh
git pull
cd deploy
docker compose up -d --build
```

New migrations apply when the API starts. Sign-ins survive the restart, because the keys that sign cookies are kept in the `api-keys` volume.

## Backups

The data is in the `db-data` volume. Back it up with a regular dump, for example from a nightly cron job:

```sh
docker compose exec -T db pg_dump -U nobacklog -Fc nobacklog > nobacklog-$(date +%F).dump
```

Restore into an empty database with `pg_restore`. Keep copies off the server. The `api-keys` volume is worth keeping too: without it, everyone is signed out and outstanding reset links stop working, but no data is lost.

## Settings reference

The API reads these environment variables (set in `compose.yaml` from `.env`):

| Variable | Purpose |
| --- | --- |
| `ConnectionStrings__DefaultConnection` | Postgres connection string |
| `Database__MigrateOnStartup` | `true`: apply migrations at startup. Only for a single API instance |
| `DataProtection__KeysDirectory` | Folder that keeps cookie and reset-link keys across restarts. Keep it private: on Linux the keys are stored unencrypted |
| `ASPNETCORE_FORWARDEDHEADERS_ENABLED` | `true` behind a proxy, so the API knows requests came over HTTPS and marks the cookie Secure |
| `Email__LinkBaseUrl` | The public address, for links in emails |
| `Email__From`, `Email__Smtp__Host`, `Port`, `EnableSsl`, `Username`, `Password` | Outgoing email |
| `Cors__AllowedOrigins__0`, `__1`, … | Only if the frontend is served from a different origin than the API |

## Other hosts

The images aren't tied to Compose:

- **Managed containers** (Fly.io, Render, Azure Container Apps, and similar): run the `api` image with the variables above and a managed Postgres. Mount a persistent disk at `/data/keys`. Run the `web` image with `SITE_ADDRESS=:80` (the host terminates TLS) and `API_UPSTREAM` set to the API's internal address. Set `TRUSTED_PROXIES` on `web` to the host's proxy range (or `private_ranges` when only the host can reach the container), so its `X-Forwarded-Proto` is believed; otherwise the session cookie isn't marked Secure.
- **Managed Postgres:** use a database whose collation is `en_US.UTF-8`, which is the default on most providers. Card order relies on it; the Postgres tests in `backend-tests/Postgres` check this.
- **Several API instances:** set `Database__MigrateOnStartup` to `false` and run migrations once per release instead. Give all instances the same keys folder (a shared volume) so a sign-in works on any of them.

## Trying it locally

To check the stack on your own machine without a domain, put these in `.env`: `SITE_ADDRESS=:80`, `PUBLIC_URL=http://localhost:8088`, `HTTP_PORT=8088`, `HTTPS_PORT=8443` and a `POSTGRES_PASSWORD`. Run `docker compose up -d --build` and open http://localhost:8088. Remove everything afterwards with `docker compose down -v --rmi local`.
