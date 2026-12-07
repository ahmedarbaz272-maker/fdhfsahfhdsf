# AuraKare Solutions Employee Portal

A responsive static recreation of the AuraKare employee sign-in page. It reproduces the split teal welcome panel, logo, form, demo access notice, and trust footer.

This is a visual-only demo: it does not submit or authenticate credentials. The password is blank, and Employee/Admin buttons only show local explanatory feedback. No credentials are sent or stored.

## Run locally

Serve the `public/` directory with any static HTTP server, for example `python3 -m http.server 3000 --directory public`. The managed project Preview runs the same static source. Published build output is copied to `dist/`.

## PHP database connection (MilesWeb)

The PDO helper is `config/database.php`; keep the `config/` directory outside the public document root where possible (the included `.htaccess` denies direct access on Apache). The helper targets the dedicated database `aurakare1_hr_portal` and defaults to `localhost` for a PHP application on the same hosting account.

Before connecting, create a **dedicated database user** in MilesWeb and grant it access only to `aurakare1_hr_portal`. Do not reuse the credentials for the existing forms database. Copy `config/database.local.php.example` to `config/database.local.php` on the server, then fill in the dedicated database username and password. That local file is ignored by Git. Alternatively, set `DB_HOST`, `DB_NAME`, `DB_USER`, and `DB_PASS` as server environment variables. If the site cannot connect with `localhost`, use the exact MySQL host shown by MilesWeb for the website.

Include the helper from PHP code with `require_once __DIR__ . '/../config/database.php';` (adjust the relative path as needed), then call `hr_portal_db()` to get the PDO connection. The helper uses exceptions, associative fetches, and native prepared statements. It does not expose database errors to visitors.

This repository's current portal UI is still static HTML/JavaScript. Adding the helper does not yet enable login, account creation, or admin authorization; those need a PHP backend and server-side session/role checks. No database username/password is stored in this repository.
