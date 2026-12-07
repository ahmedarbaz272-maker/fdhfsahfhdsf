<?php

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

function portal_mount_path(): string
{
    $scriptPath = (string) ($_SERVER['SCRIPT_NAME'] ?? '');
    $portalPath = preg_replace('~/api(?:/admin)?/[^/]+$~', '', $scriptPath) ?? '';
    return ($portalPath === '' || $portalPath === '.' || $portalPath === '/') ? '' : rtrim($portalPath, '/');
}

function portal_start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_name('aurakare_portal');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => portal_mount_path() === '' ? '/' : portal_mount_path() . '/',
        'secure' => !empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off',
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_start();

    header('Cache-Control: no-store, private');
    header('Pragma: no-cache');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
}

function portal_json(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function portal_method(string $method): void
{
    if (strtoupper($_SERVER['REQUEST_METHOD'] ?? '') !== strtoupper($method)) {
        header('Allow: ' . strtoupper($method));
        portal_json(['error' => 'Method not allowed.'], 405);
    }
}

function portal_input(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || strlen($raw) > 16384) {
        portal_json(['error' => 'Invalid request.'], 400);
    }

    $data = json_decode($raw, true);
    if (!is_array($data)) {
        portal_json(['error' => 'Invalid request.'], 400);
    }

    return $data;
}

function portal_csrf_token(): string
{
    if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }

    return $_SESSION['csrf_token'];
}

function portal_require_csrf(): void
{
    $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    $expected = $_SESSION['csrf_token'] ?? '';
    if (!is_string($provided) || !is_string($expected) || $expected === '' || !hash_equals($expected, $provided)) {
        portal_json(['error' => 'Your session expired. Refresh the page and try again.'], 419);
    }
}

function portal_user(): ?array
{
    $user = $_SESSION['portal_user'] ?? null;
    return is_array($user) ? $user : null;
}

function portal_require_user(): array
{
    $user = portal_user();
    if ($user === null || !isset($user['id'], $user['role'], $user['email'])) {
        portal_json(['error' => 'Sign in required.'], 401);
    }

    try {
        $statement = portal_db()->prepare('SELECT id, email, role, status, auth_version FROM users WHERE id = :id LIMIT 1');
        $statement->execute(['id' => (int) $user['id']]);
        $current = $statement->fetch();
    } catch (Throwable $exception) {
        portal_log_error($exception);
        portal_json(['error' => 'The portal could not verify this session.'], 503);
    }

    if (!is_array($current) || $current['status'] !== 'active'
        || (int) $current['auth_version'] !== (int) ($user['auth_version'] ?? 0)) {
        unset($_SESSION['portal_user']);
        portal_json(['error' => 'Your session is no longer valid. Sign in again.'], 401);
    }

    $user = [
        'id' => (int) $current['id'],
        'email' => (string) $current['email'],
        'role' => (string) $current['role'],
        'auth_version' => (int) $current['auth_version'],
    ];
    $_SESSION['portal_user'] = $user;
    return $user;
}

function portal_require_admin(): array
{
    $user = portal_require_user();
    if ($user['role'] !== 'admin') {
        portal_json(['error' => 'Administrator access required.'], 403);
    }

    return $user;
}

function portal_db(): PDO
{
    return hr_portal_db();
}

function portal_log_error(Throwable $exception): void
{
    error_log('AuraKare portal API error: ' . $exception->getMessage());
}

function portal_issue_account_link(PDO $pdo, int $userId, ?string $mountPathOverride = null): string
{
    $token = bin2hex(random_bytes(32));
    $pdo->beginTransaction();
    try {
        $revoke = $pdo->prepare('UPDATE account_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = :user_id AND used_at IS NULL');
        $revoke->execute(['user_id' => $userId]);
        $insert = $pdo->prepare(
            'INSERT INTO account_tokens (user_id, token_hash, expires_at) '
            . 'VALUES (:user_id, :token_hash, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR))'
        );
        $insert->execute(['user_id' => $userId, 'token_hash' => hash('sha256', $token)]);
        $pdo->commit();
    } catch (Throwable $exception) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $exception;
    }

    $mountPath = rtrim($mountPathOverride ?? portal_mount_path(), '/');
    return $mountPath . '/activate.html#token=' . $token;
}
