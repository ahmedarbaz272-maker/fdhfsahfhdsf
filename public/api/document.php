<?php

declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';
portal_start_session();

try {
    $user = portal_require_user();
    $id = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT);
    if ($id === false || $id === null || $id < 1) {
        http_response_code(404);
        exit;
    }

    $db = portal_db();
    if (($user['role'] ?? '') === 'admin') {
        $statement = $db->prepare('SELECT id, title FROM hr_documents WHERE id = :id LIMIT 1');
        $statement->execute(['id' => (int) $id]);
    } else {
        $statement = $db->prepare("SELECT id, title FROM hr_documents WHERE id = :id AND status = 'published' AND ((target_user_id = :uid AND audience = 'employee') OR (target_user_id IS NULL AND audience IN ('all', 'employee'))) LIMIT 1");
        $statement->execute(['id' => (int) $id, 'uid' => (int) $user['id']]);
    }
    if (!is_array($statement->fetch())) {
        http_response_code(404);
        exit;
    }

    $privateRoot = getenv('HR_PORTAL_PRIVATE_ROOT');
    if (!is_string($privateRoot) || $privateRoot === '') {
        $localProjectRoot = dirname(__DIR__, 2);
        $privateRoot = is_file($localProjectRoot . '/app/bootstrap.php')
            ? $localProjectRoot
            : dirname($localProjectRoot) . '/hr-portal-private';
    }
    $storageDir = rtrim($privateRoot, DIRECTORY_SEPARATOR) . '/uploads/documents';
    $files = glob($storageDir . '/' . (int) $id . '.*');
    $file = is_array($files) && count($files) === 1 ? $files[0] : null;
    $realStorage = realpath($storageDir);
    $realFile = $file !== null ? realpath($file) : false;
    if ($realStorage === false || $realFile === false || !str_starts_with($realFile, rtrim($realStorage, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR) || !is_file($realFile)) {
        http_response_code(404);
        exit;
    }

    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($realFile);
    if (!in_array($mime, ['application/pdf', 'image/jpeg'], true)) {
        http_response_code(415);
        exit;
    }
    $extension = strtolower(pathinfo($realFile, PATHINFO_EXTENSION));
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . (string) filesize($realFile));
    header('Content-Disposition: inline; filename="document-' . (int) $id . '.' . ($extension === 'jpeg' ? 'jpg' : $extension) . '"');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, no-store');
    readfile($realFile);
} catch (Throwable $exception) {
    portal_log_error($exception);
    http_response_code(500);
}
