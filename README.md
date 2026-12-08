# AuraKare Solutions Employee Portal

The portal provides a PHP/MySQL sign-in flow, role-checked administrator, manager, supervisor, engineer, and associate sessions, secure logout, administrator-managed invitations, one-time password activation/reset links, and core HR workspace modules for profiles, attendance, leave requests, monthly performance reviews, notices, events, and shared policy/document links. Each role has its own portal route and a signed-in account is redirected to the matching route. Administrators can upload JPG/JPEG/PDF documents up to 10 MB, edit document metadata, and permanently delete documents. The portal does not include payroll, medical records, automatic leave accrual, or email delivery.

## Requirements

Use PHP 8.1 or later with `pdo_mysql` enabled, MariaDB/MySQL, and HTTPS. The PHP app files must be served by the PHP-enabled MilesWeb hosting account; a static preview or `python -m http.server` cannot run the API.

## Database and server-only credentials

The MilesWeb database is `aurakare1_hr_portal`, and its dedicated user is `aurakare1_hr_portal_app`. Keep that user limited to this database. On the server, copy `config/database.local.php.example` to `config/database.local.php` and enter the password privately in that server-side copy, or configure `DB_HOST`, `DB_NAME`, `DB_USER`, and `DB_PASS` as environment variables. The local config is excluded from Git. The default host is `localhost`; if MilesWeb documents a different MySQL host for the account, set that exact value.

For a new database, import `database/schema.sql`, then import `database/migrations/2026-12-08-role-portals.sql` and the HR migrations. For the existing database, confirm that `database/migrations/2026-12-07-auth-tokens.sql` has already been applied, back up the database, then import `database/migrations/2026-12-08-role-portals.sql` once before deploying the updated API. The role migration maps legacy `employee` accounts to `associate`, adds `manager`, `supervisor`, and `engineer`, and marks `ahmed.arbaz@aurakaresollutions.com` as the primary administrator. Do not re-import a migration unless its effects have been checked.
The administrator activity feed additionally uses `database/migrations/2026-12-08-hr-activity-log.sql`. Back up the database before importing this additive migration once. Import it before deploying the API code that writes to or reads from `hr_activity_log`.

## MilesWeb deployment layout

Keep the existing corporate homepage intact. Create an isolated directory such as `public_html/hr-portal/` and copy the **contents** of this repository's `public/` directory there. Do not copy the repository's static homepage into the top-level `public_html/` directory.

Keep private code outside the web root, for example in `/home/ACCOUNT/hr-portal-private/`, with `app/` and `config/` directly inside it. Set the PHP environment variable `HR_PORTAL_PRIVATE_ROOT` to that directory if supported. Otherwise, the API bootstrap checks for a sibling directory named `hr-portal-private` next to the project root; confirm your actual hosting paths match this fallback. Put the password-bearing `config/database.local.php` in the private `config/` directory. Do not replace it with the blank example or commit it. Keep `scripts/` and `database/` private as well. If your hosting provider only permits a document root of `public_html`, keep all PHP private code outside it; the API entry point will not expose that code.

The public portal chooser is `https://aurakaresollutions.com/hr-portal/`. Role routes are `/hr-portal/admin/`, `/hr-portal/manager/`, `/hr-portal/supervisor/`, `/hr-portal/engineer/`, and `/hr-portal/associate/`; `/hr-portal/employee/` remains as a compatibility route for existing accounts. Each login page submits its expected role, and the server rejects valid accounts that try the wrong role-specific portal. The same session redirects to the matching portal if a signed-in user opens the other path. Before using the site, verify PHP 8.1+, `pdo_mysql`, HTTPS, and writable PHP session storage in MilesWeb. Test `https://aurakaresollutions.com/hr-portal/api/csrf.php`; it should return JSON with a `csrfToken` field, not the PHP source code or a hosting error page.

For this HR-module update, back up `aurakare1_hr_portal` in phpMyAdmin, import `database/migrations/2026-12-08-hr-modules.sql` once, then update the contents of `public_html/hr-portal/` from this repository's `public/` folder. Preserve the existing private `hr-portal-private/config/database.local.php`; never upload or overwrite it from the development checkout. Keep the corporate homepage and all private project files outside the portal's public folder. GitHub Pages cannot run this PHP/MySQL backend; MilesWeb remains the application host.
For the administrator activity-feed release, export a fresh database backup, import `database/migrations/2026-12-08-hr-activity-log.sql` once, and verify the `hr_activity_log` table exists before deploying the updated public files. Then update only `public_html/hr-portal/` from `public/`; preserve the private database config and the corporate homepage. Do not deploy the new API ahead of this migration.

## First administrator activation

Both pre-seeded administrator accounts are pending and have no password hash. `ahmed.arbaz@aurakaresollutions.com` is the primary administrator. No public self-signup or password-reset endpoint exists. On the hosting account, run the CLI script once per administrator to issue a random, single-use link that expires after 24 hours:

```sh
php scripts/create-account-link.php ahmed.arbaz@aurakaresollutions.com https://aurakaresollutions.com/hr-portal
php scripts/create-account-link.php kainat.parveen@aurakaresollutions.com https://aurakaresollutions.com/hr-portal
```

Run this from the private project root (adjust paths for your hosting layout; the second argument is the portal base URL and may include `/hr-portal`). Share each output link privately with only its intended account holder. Each person sets a password of at least 12 characters on the portal's `activate.html` page; only a password hash is stored. If MilesWeb does not provide SSH/Terminal, use a trusted local terminal with the same private config and network access to the database, or ask MilesWeb how to run a PHP CLI command. Do not expose the link in a public post or repository.

After an administrator signs in, the admin workspace can create pending employee accounts and issue activation or reset links. Those links are displayed once in the administrator session; send them privately. The application does not send email automatically. Password changes increment an auth version so existing sessions become invalid.

## Endpoints and security behavior

- `POST /api/login.php`: verifies an active account's password using `password_verify`, regenerates the session ID, and returns the authenticated role.
- `POST /api/login.php` also accepts the expected `portalRole` (`admin`, `manager`, `supervisor`, `engineer`, `associate`, or legacy `employee`) from the role-specific login pages and returns `403` when the authenticated account does not match that portal.
- `GET /api/me.php`: returns the signed-in account, if any; it checks current database status and role/version.
- `POST /api/logout.php`: CSRF-protected server-side session invalidation.
- `POST /api/activate.php`: consumes a hashed one-time activation/reset token and stores a `password_hash()` value.
- `/api/admin/users.php`: requires an active administrator session for account listing, employee invitations, and reset-link issuance.
- `/api/hr.php`: provides role-scoped HR data and CSRF-protected attendance, leave, performance, notice, event, document upload/edit/delete, profile, and activity-feed actions. Employees receive only their own private records; admins can access company-wide records and the activity feed. Employees see published content for their audience.
- `/api/document.php`: authenticates and streams uploaded JPG/JPEG/PDF documents only to administrators or employees authorized by the document audience and publication status.
- Session cookies are HTTP-only, SameSite Strict, and Secure when HTTPS is detected. Mutating API requests require a session-bound CSRF token. API errors do not return database credentials or raw SQL details.

`config/database.php` provides the PDO connection and reads credentials from the ignored local file or server environment. `app/bootstrap.php` contains shared session, CSRF, role-check, and token helpers. Never commit or deploy the development checkout's `config/database.local.php`; preserve the host-specific file privately. The `public/api/_bootstrap.php` entry point resolves the private code from `HR_PORTAL_PRIVATE_ROOT` or the documented sibling fallback.

## Development and checks

The `public/` folder is the web root. For visual changes, a static server can serve the HTML/CSS/JS, but the sign-in flow requires PHP and MySQL. Run PHP syntax checks with:

```sh
find app public scripts config -name '*.php' -print0 | xargs -0 -n1 php -l
```

The admin role and employee record ownership are enforced on the server; hiding controls in JavaScript does not grant or protect access. Leave is request/approval only, without balance or pay calculations. Attendance timestamps and event scheduling use UTC. Uploaded documents are kept under the private portal storage root and are served through the authenticated document endpoint. HR data, payroll, medical records, and leave rules should follow company policy before any future expansion.
