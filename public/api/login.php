<?php

declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';
portal_start_session();
portal_method('POST');
portal_require_csrf();
$input = portal_input();
$email = strtolower(trim((string) ($input['email'] ?? '')));
$password = (string) ($input['password'] ?? '');
$portalRole = (string) ($input['portalRole'] ?? '');

if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '' || strlen($password) > 1024) {
    portal_json(['error' => 'Enter a valid work email and password.'], 422);
}
if ($portalRole !== '' && !in_array($portalRole, ['admin', 'manager', 'supervisor', 'engineer', 'associate', 'employee'], true)) {
    portal_json(['error' => 'Choose a valid portal.'], 422);
}

try {
    $pdo = portal_db();
    $ipHash = hash('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
    $emailHash = hash('sha256', $email);
    $ipCount = $pdo->prepare(
        'SELECT COUNT(*) FROM auth_login_attempts WHERE ip_hash = :ip_hash '
        . 'AND attempted_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 15 MINUTE)'
    );
    $ipCount->execute(['ip_hash' => $ipHash]);
    $emailCount = $pdo->prepare(
        'SELECT COUNT(*) FROM auth_login_attempts WHERE email_hash = :email_hash '
        . 'AND attempted_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 15 MINUTE)'
    );
    $emailCount->execute(['email_hash' => $emailHash]);
    if ((int) $ipCount->fetchColumn() >= 30 || (int) $emailCount->fetchColumn() >= 8) {
        header('Retry-After: 900');
        portal_json(['error' => 'Too many sign-in attempts. Wait 15 minutes and try again.'], 429);
    }
    if (random_int(1, 100) === 1) {
        $pdo->exec('DELETE FROM auth_login_attempts WHERE attempted_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)');
    }

    $statement = $pdo->prepare(
        'SELECT id, email, password_hash, role, status, auth_version FROM users WHERE email = :email LIMIT 1'
    );
    $statement->execute(['email' => $email]);
    $user = $statement->fetch();

    // Run a password hash check for missing/ineligible accounts too, reducing account enumeration by timing.
    $dummyHash = '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi';
    $hash = is_array($user) && is_string($user['password_hash'] ?? null) && $user['password_hash'] !== ''
        ? $user['password_hash']
        : $dummyHash;
    $passwordMatches = password_verify($password, $hash);

    if (!is_array($user) || $user['status'] !== 'active' || !$passwordMatches) {
        $attempt = $pdo->prepare(
            'INSERT INTO auth_login_attempts (ip_hash, email_hash, attempted_at) VALUES (:ip_hash, :email_hash, UTC_TIMESTAMP())'
        );
        $attempt->execute(['ip_hash' => $ipHash, 'email_hash' => $emailHash]);
        portal_json(['error' => 'Sign-in failed. Check your details, or ask an administrator for an activation link.'], 401);
    }

    if (!in_array($user['role'], ['admin', 'manager', 'supervisor', 'engineer', 'associate'], true)) {
        portal_json(['error' => 'This account cannot sign in. Contact support.'], 403);
    }
    $portalMatches = $portalRole === ''
        || ($portalRole === 'employee' && $user['role'] !== 'admin')
        || $user['role'] === $portalRole;
    if (!$portalMatches) {
        $accountType = $user['role'] === 'admin' ? 'administrator' : ucfirst((string) $user['role']);
        portal_json(['error' => 'This is a ' . $accountType . ' account. Please use the matching portal.'], 403);
    }

    $clearAttempts = $pdo->prepare('DELETE FROM auth_login_attempts WHERE email_hash = :email_hash');
    $clearAttempts->execute(['email_hash' => $emailHash]);

    session_regenerate_id(true);
    $_SESSION['portal_user'] = [
        'id' => (int) $user['id'],
        'email' => (string) $user['email'],
        'role' => (string) $user['role'],
        'auth_version' => (int) $user['auth_version'],
    ];
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

    portal_json([
        'user' => [
            'id' => $_SESSION['portal_user']['id'],
            'email' => $_SESSION['portal_user']['email'],
            'role' => $_SESSION['portal_user']['role'],
        ],
        'csrfToken' => $_SESSION['csrf_token'],
    ]);
} catch (Throwable $exception) {
    portal_log_error($exception);
    portal_json(['error' => 'The portal could not complete sign-in. Check the server database configuration.'], 500);
}
