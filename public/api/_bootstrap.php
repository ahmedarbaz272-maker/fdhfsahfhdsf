<?php

declare(strict_types=1);

$privateRoot = getenv('HR_PORTAL_PRIVATE_ROOT');
if (!is_string($privateRoot) || $privateRoot === '') {
    $localProjectRoot = dirname(__DIR__, 2);
    $privateRoot = is_file($localProjectRoot . '/app/bootstrap.php')
        ? $localProjectRoot
        : dirname($localProjectRoot) . '/hr-portal-private';
}

$bootstrapPath = rtrim($privateRoot, DIRECTORY_SEPARATOR) . '/app/bootstrap.php';
if (!is_file($bootstrapPath)) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, private');
    echo json_encode(['error' => 'The portal server files are not configured.']);
    exit;
}

require_once $bootstrapPath;
