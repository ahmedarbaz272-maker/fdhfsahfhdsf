<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../app/bootstrap.php';

$email = strtolower(trim((string) ($argv[1] ?? '')));
$baseUrlValue = $argv[2] ?? getenv('HR_PORTAL_BASE_URL');
$baseUrl = rtrim(trim(is_string($baseUrlValue) ? $baseUrlValue : ''), '/');

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "Usage: php scripts/create-account-link.php <email> https://portal.example.com/hr-portal\n");
    exit(2);
}

$parts = $baseUrl === '' ? false : parse_url($baseUrl);
$isLocalhost = is_array($parts) && in_array($parts['host'] ?? '', ['localhost', '127.0.0.1'], true);
$basePath = is_array($parts) ? rtrim((string) ($parts['path'] ?? ''), '/') : '';
if (!is_array($parts) || empty($parts['host']) || (($parts['scheme'] ?? '') !== 'https' && !$isLocalhost)
    || ($basePath !== '' && !preg_match('#^/(?:[A-Za-z0-9._~-]+/)*[A-Za-z0-9._~-]*$#', $basePath))
    || preg_match('~(?:^|/)\.\.(?:/|$)~', $basePath)
    || isset($parts['user']) || isset($parts['pass']) || isset($parts['query']) || isset($parts['fragment'])) {
    fwrite(STDERR, "Pass a valid HTTPS base URL (except localhost), with no query or fragment.\n");
    exit(2);
}
$origin = $parts['scheme'] . '://' . $parts['host'];
if (isset($parts['port'])) {
    $origin .= ':' . $parts['port'];
}

try {
    $pdo = portal_db();
    $statement = $pdo->prepare('SELECT id, email, role, status FROM users WHERE email = :email LIMIT 1');
    $statement->execute(['email' => $email]);
    $user = $statement->fetch();
    if (!is_array($user) || $user['status'] === 'disabled') {
        fwrite(STDERR, "No eligible account was found for that email.\n");
        exit(1);
    }

    $path = portal_issue_account_link($pdo, (int) $user['id'], $basePath);
    $link = $origin . $path;
    fwrite(STDOUT, "Account: {$user['email']} ({$user['role']}, {$user['status']})\n");
    fwrite(STDOUT, "One-time private link (expires in 24 hours; send only to the account holder):\n{$link}\n");
} catch (Throwable $exception) {
    portal_log_error($exception);
    fwrite(STDERR, "Could not create an account link. Verify database settings and the auth migration.\n");
    exit(1);
}
