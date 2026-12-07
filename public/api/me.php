<?php

declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';
portal_start_session();
portal_method('GET');

try {
    $user = portal_user();
    if ($user !== null) {
        $statement = portal_db()->prepare('SELECT id, email, role, status, auth_version FROM users WHERE id = :id LIMIT 1');
        $statement->execute(['id' => (int) ($user['id'] ?? 0)]);
        $current = $statement->fetch();
        if (!is_array($current) || $current['status'] !== 'active'
            || (int) $current['auth_version'] !== (int) ($user['auth_version'] ?? 0)) {
            unset($_SESSION['portal_user']);
            $user = null;
        } else {
            $user = [
                'id' => (int) $current['id'],
                'email' => (string) $current['email'],
                'role' => (string) $current['role'],
                'auth_version' => (int) $current['auth_version'],
            ];
            $_SESSION['portal_user'] = $user;
        }
    }

    $safeUser = $user === null ? null : ['id' => $user['id'], 'email' => $user['email'], 'role' => $user['role']];
    portal_json(['user' => $safeUser, 'csrfToken' => portal_csrf_token()]);
} catch (Throwable $exception) {
    portal_log_error($exception);
    portal_json(['error' => 'The portal could not check the current session.'], 500);
}
