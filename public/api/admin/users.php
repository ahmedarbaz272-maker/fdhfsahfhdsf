<?php

declare(strict_types=1);

require_once __DIR__ . '/../_bootstrap.php';
portal_start_session();
$admin = portal_require_admin();

try {
    $pdo = portal_db();
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
        $statement = $pdo->query('SELECT id, email, role, is_primary_admin, status, created_at FROM users ORDER BY created_at DESC, id DESC');
        portal_json(['users' => $statement->fetchAll(), 'adminEmail' => $admin['email']]);
    }

    portal_method('POST');
    portal_require_csrf();
    $input = portal_input();
    $action = (string) ($input['action'] ?? 'invite');

    if ($action === 'invite') {
        $email = strtolower(trim((string) ($input['email'] ?? '')));
        $role = strtolower(trim((string) ($input['role'] ?? 'associate')));
        if (!in_array($role, ['admin', 'manager', 'supervisor', 'engineer', 'associate'], true)) {
            portal_json(['error' => 'Choose a valid account role.'], 422);
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254) {
            portal_json(['error' => 'Enter a valid work email.'], 422);
        }

        $insert = $pdo->prepare("INSERT INTO users (email, role, status) VALUES (:email, :role, 'pending')");
        try {
            $insert->execute(['email' => $email, 'role' => $role]);
        } catch (PDOException $exception) {
            if ((string) $exception->getCode() === '23000') {
                portal_json(['error' => 'An account with that email already exists.'], 409);
            }
            throw $exception;
        }

        $userId = (int) $pdo->lastInsertId();
        $activationPath = portal_issue_account_link($pdo, $userId);
        portal_json([
            'ok' => true,
            'message' => ucfirst($role) . ' account created as pending. Share this one-time link privately; it expires in 24 hours.',
            'activationPath' => $activationPath,
        ], 201);
    }

    if ($action === 'reset') {
        $userId = filter_var($input['userId'] ?? null, FILTER_VALIDATE_INT);
        if ($userId === false || $userId === null || $userId < 1) {
            portal_json(['error' => 'Select a valid account.'], 422);
        }
        $select = $pdo->prepare('SELECT id, status FROM users WHERE id = :id LIMIT 1');
        $select->execute(['id' => (int) $userId]);
        $target = $select->fetch();
        if (!is_array($target) || $target['status'] === 'disabled') {
            portal_json(['error' => 'That account cannot receive a link.'], 404);
        }

        $path = portal_issue_account_link($pdo, (int) $target['id']);
        portal_json([
            'ok' => true,
            'message' => 'One-time account link created. Share it privately; it expires in 24 hours.',
            'activationPath' => $path,
        ]);
    }

    portal_json(['error' => 'Unsupported account action.'], 422);
} catch (Throwable $exception) {
    portal_log_error($exception);
    portal_json(['error' => 'The account request could not be completed. Check the server database configuration.'], 500);
}
