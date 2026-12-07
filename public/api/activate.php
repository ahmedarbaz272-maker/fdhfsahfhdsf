<?php

declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';
portal_start_session();
portal_method('POST');
portal_require_csrf();
$input = portal_input();
$token = strtolower(trim((string) ($input['token'] ?? '')));
$password = (string) ($input['password'] ?? '');

if (!preg_match('/^[a-f0-9]{64}$/', $token) || strlen($password) < 12 || strlen($password) > 1024) {
    portal_json(['error' => 'Use a valid invitation link and a password of at least 12 characters.'], 422);
}

try {
    $pdo = portal_db();
    $pdo->beginTransaction();
    $statement = $pdo->prepare(
        'SELECT t.id AS token_id, t.user_id, u.status '
        . 'FROM account_tokens t INNER JOIN users u ON u.id = t.user_id '
        . 'WHERE t.token_hash = :token_hash AND t.used_at IS NULL '
        . 'AND t.expires_at > UTC_TIMESTAMP() FOR UPDATE'
    );
    $statement->execute(['token_hash' => hash('sha256', $token)]);
    $record = $statement->fetch();

    if (!is_array($record) || $record['status'] === 'disabled') {
        $pdo->rollBack();
        portal_json(['error' => 'This link is invalid, expired, already used, or unavailable. Ask an administrator for a new link.'], 400);
    }

    $passwordHash = password_hash($password, PASSWORD_DEFAULT);
    if (!is_string($passwordHash)) {
        throw new RuntimeException('Password hashing failed.');
    }

    $updateUser = $pdo->prepare(
        "UPDATE users SET password_hash = :password_hash, status = 'active', auth_version = auth_version + 1, "
        . 'email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP()) WHERE id = :id'
    );
    $updateUser->execute(['password_hash' => $passwordHash, 'id' => (int) $record['user_id']]);

    $consume = $pdo->prepare('UPDATE account_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = :user_id AND used_at IS NULL');
    $consume->execute(['user_id' => (int) $record['user_id']]);
    $pdo->commit();

    portal_json(['ok' => true, 'message' => 'Your password is set. You can now sign in.']);
} catch (Throwable $exception) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    portal_log_error($exception);
    portal_json(['error' => 'The password could not be set. Please try again or ask an administrator for a new link.'], 500);
}
