# AuraKare Solutions Employee Portal

The portal provides a PHP/MySQL sign-in flow, role-checked employee and administrator sessions, secure logout, administrator-managed employee invitations, and one-time password activation/reset links. The portal does not include HR records, payroll, document storage, or email delivery.

## Requirements

Use PHP 8.1 or later with `pdo_mysql` enabled, MariaDB/MySQL, and HTTPS. The PHP app files must be served by the PHP-enabled MilesWeb hosting account; a static preview or `python -m http.server` cannot run the API.

## Database and server-only credentials

The MilesWeb database is `aurakare1_hr_portal`, and its dedicated user is `aurakare1_hr_portal_app`. Keep that user limited to this database. On the server, copy `config/database.local.php.example` to `config/database.local.php` and enter the password privately in that server-side copy, or configure `DB_HOST`, `DB_NAME`, `DB_USER`, and `DB_PASS` as environment variables. The local config is excluded from Git. The default host is `localhost`; if MilesWeb documents a different MySQL host for the account, set that exact value.

For a new database, import `database/schema.sql`. For the database already initialized before this authentication update, import `database/migrations/2026-12-07-auth-tokens.sql` once. It adds `auth_version` and the hashed, expiring `account_tokens` table. Never import that migration a second time unless you first confirm whether the column already exists.

## MilesWeb deployment layout

Keep the existing corporate homepage intact. Create an isolated directory such as `public_html/hr-portal/` and copy the **contents** of this repository's `public/` directory there. Do not copy the repository's static homepage into the top-level `public_html/` directory.

Keep private code outside the web root, for example in `/home/ACCOUNT/hr-portal-private/`, with `app/` and `config/` directly inside it. Set the PHP environment variable `HR_PORTAL_PRIVATE_ROOT` to that directory if supported. Otherwise, the API bootstrap checks for a sibling directory named `hr-portal-private` next to the project root; confirm your actual hosting paths match this fallback. Put the password-bearing `config/database.local.php` in the private `config/` directory. Do not replace it with the blank example or commit it. Keep `scripts/` and `database/` private as well. If your hosting provider only permits a document root of `public_html`, keep all PHP private code outside it; the API entry point will not expose that code.

The public URL will be `https://aurakaresollutions.com/hr-portal/`. Before using the site, verify PHP 8.1+, `pdo_mysql`, HTTPS, and writable PHP session storage in MilesWeb. Test `https://aurakaresollutions.com/hr-portal/api/csrf.php`; it should return JSON with a `csrfToken` field, not the PHP source code or a hosting error page.

## First administrator activation

Both pre-seeded administrator accounts are pending and have no password hash. No public self-signup or password-reset endpoint exists. On the hosting account, run the CLI script once per administrator to issue a random, single-use link that expires after 24 hours:

```sh
php scripts/create-account-link.php ahmed.arbaz@aurakaresollutions.com https://aurakaresollutions.com/hr-portal
php scripts/create-account-link.php kainat.parveen@aurakaresollutions.com https://aurakaresollutions.com/hr-portal
```

Run this from the private project root (adjust paths for your hosting layout; the second argument is the portal base URL and may include `/hr-portal`). Share each output link privately with only its intended account holder. Each person sets a password of at least 12 characters on the portal's `activate.html` page; only a password hash is stored. If MilesWeb does not provide SSH/Terminal, use a trusted local terminal with the same private config and network access to the database, or ask MilesWeb how to run a PHP CLI command. Do not expose the link in a public post or repository.

After an administrator signs in, the admin workspace can create pending employee accounts and issue activation or reset links. Those links are displayed once in the administrator session; send them privately. The application does not send email automatically. Password changes increment an auth version so existing sessions become invalid.

## Endpoints and security behavior

- `POST /api/login.php`: verifies an active account's password using `password_verify`, regenerates the session ID, and returns the authenticated role.
- `GET /api/me.php`: returns the signed-in account, if any; it checks current database status and role/version.
- `POST /api/logout.php`: CSRF-protected server-side session invalidation.
- `POST /api/activate.php`: consumes a hashed one-time activation/reset token and stores a `password_hash()` value.
- `/api/admin/users.php`: requires an active administrator session for account listing, employee invitations, and reset-link issuance.
- Session cookies are HTTP-only, SameSite Strict, and Secure when HTTPS is detected. Mutating API requests require a session-bound CSRF token. API errors do not return database credentials or raw SQL details.

`config/database.php` provides the PDO connection and reads credentials from the ignored local file or server environment. `app/bootstrap.php` contains shared session, CSRF, role-check, and token helpers. Do not deploy the `config/database.local.php` file from this development workspace because its password field is blank; preserve or privately populate the host-only file instead. The `public/api/_bootstrap.php` entry point resolves the private code from `HR_PORTAL_PRIVATE_ROOT` or the documented sibling fallback.

## Development and checks

The `public/` folder is the web root. For visual changes, a static server can serve the HTML/CSS/JS, but the sign-in flow requires PHP and MySQL. Run PHP syntax checks with:

```sh
find app public scripts config -name '*.php' -print0 | xargs -0 -n1 php -l
```

The admin role is enforced on the server; hiding the admin UI in JavaScript alone does not grant or protect access. Employee/admin workspaces are account-aware, but domain-specific HR functions still need to be added separately.
