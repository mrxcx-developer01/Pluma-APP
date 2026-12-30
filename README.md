# Pluma

Multi-school learning workspace: responsive website backed by one ASP.NET Core .NET 8 API and PostgreSQL.

## Repository layout

```text
backend/                  ASP.NET Core .NET 8 minimal API (Pluma.Api.csproj)
  Program.cs              Routes, auth, validation, rate limiting
  Models.cs               DTOs and domain models (namespace Pluma.Api)
  appsettings.json        Non-secret defaults (local secrets via environment / appsettings.Development.json)
  Properties/launchSettings.json
frontend/                 Static vanilla HTML/CSS/JS website (no build or npm install required)
  index.html              Entry point, API/school config meta tags, CSP location
  script.js               Bootstrap configuration (API/school meta, theme, fonts)
  app.js                  Application UI and API logic (uses jQuery)
  style.css, legal.css    Main and legal-page styles
  privacy-policy.html, terms.html
  library/jquery.min.js   Vendored jQuery 4.1.0 (pinned, no npm dependency)
database/
  schema.sql              Initial PostgreSQL schema (used by docker-compose on fresh volume)
  migrations/             Reviewed incremental SQL migrations (001_..., 002_...)
security-pentest/         Authorized local security test harness and audit reports
  results/                Generated JSON/Markdown run outputs (single output directory)
docker-compose.yml        Local PostgreSQL 17 container bound to 127.0.0.1:5433
PLAN.md                   Product, scope, workflow and QA plan
DATA_INVENTORY.md         Field-level data inventory
PRIVACY_POLICY.md, TERMS_AND_CONDITIONS.md
```

Naming is consistently lowercase kebab-case for directories; the .NET project/namespace stays `Pluma.Api` to match the C# code.

## Local setup

Requirements: .NET 8 SDK/runtime, Docker Desktop or PostgreSQL 17, Python 3 only for the optional pentest harness. Node/npm is **not** required - jQuery is vendored in `frontend/library/`.

1. Start local PostgreSQL 17. It binds only to `127.0.0.1:5433` and initializes a fresh volume from `database/schema.sql`:

   ```powershell
   docker compose up -d postgres
   ```

   Compose credentials are local development-only. Do not use them with real data. `database/schema.sql` is the initial schema, not an upgrade migration. If the volume already exists, apply reviewed migrations from `database/migrations/`; do not delete a volume containing data.

2. In an API terminal, set process-only development secrets and start the API:

   ```powershell
   $env:Jwt__Key = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
   $env:Bootstrap__Key = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
   dotnet run --project .\backend\Pluma.Api.csproj
   ```

   The local API listens on `http://localhost:5000`. Bootstrap the initial school and school-admin account once with the **local admin credentials**:

   | Field | Value |
   |---|---|
   | Admin email | `admin@pluma.local` |
   | Admin password | `PlumaAdmin2026!` |
   | School slug | `demo-school` |

   ```powershell
   $body = @{ schoolName='Demo School'; slug='demo-school'; adminName='School Admin'; adminEmail='admin@pluma.local'; adminPassword='PlumaAdmin2026!' } | ConvertTo-Json
   Invoke-RestMethod -Uri http://localhost:5000/api/v1/auth/bootstrap-school -Method Post -Headers @{ 'X-Pluma-Bootstrap'=$env:Bootstrap__Key } -ContentType 'application/json' -Body $body
   ```

   **Only the school administrator can use these credentials:** the website signs in with `POST /api/v1/auth/admin/login`, which rejects every non-`school_admin` account with `403`, and public self-registration is limited to `student` and `parent` (no admin role is offered or accepted). Standalone demo mode applies the same rule: `admin@pluma.local` + `PlumaAdmin2026!` is the only way to reach admin features, and that email is reserved so no one can register with it.

   These credentials are **local/demo only** and are visible in `frontend/app.js`; change them and keep secrets out of client-side code before any real deployment. Keep the bootstrap key secret and remove/disable it after the first school is provisioned.

3. Serve the website from another terminal:

   ```powershell
   py -m http.server 5500 --directory .\frontend
   ```

   Open `http://localhost:5500`. The API address and school slug are set via the `pluma-api` and `pluma-school` meta tags in `frontend/index.html`; change them (and add a CSP) for a deployment. Leave `pluma-api` empty (`content=""`) to run in standalone demo mode using the same admin credential.

   **Language and lockout:** the `Filipino` / `English` button switches the entire sign-in flow, navigation, and security notices to exact Filipino translations and remembers the choice. Repeated failed or rate-limited sign-ins show a red notice with a live countdown that escalates from 1 minute to 5 minutes (1  2  3  4  5 min) if the user keeps trying, persisted across refreshes.

   **Mobile app view preview:** on a phone the signed-in workspace uses a mobile app layout - a compact two-row header, a bottom tab bar (Home, Classes, Inbox, More), a grouped "More" sheet for secondary sections, and single-column cards instead of sideways-scrolling tables. On desktop, click **Mobile preview** in the header to inspect that same 390 px mobile view inside a phone frame.

## Security testing

See `security-pentest/README.md`. All generated results are written to `security-pentest/results/` and only authorized disposable local instances should be tested.

## Important unfinished production work

This is a real project foundation, not a complete production release. Email delivery/verification/reset hardening, mandatory MFA flows, refresh-token rotation/revocation, platform-operator provisioning UI, realtime SignalR/outbox dispatcher, persistent offline queue, object-storage upload/scanning, notification preferences/delivery, complete CRUD/edit/delete for all domain screens, formal versioned migration tooling, strict CSP/HTTP security headers, and automated tests still need implementation. Do not put real student data into this build until these gaps and the QA gates in `PLAN.md` are closed.