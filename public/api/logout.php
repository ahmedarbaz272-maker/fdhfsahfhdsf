<?php

declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';
portal_start_session();
portal_method('POST');
portal_require_csrf();

$_SESSION = [];
$params = session_get_cookie_params();
setcookie(session_name(), '', [
    'expires' => time() - 42000,
    'path' => $params['path'] ?: '/',
    'domain' => $params['domain'],
    'secure' => $params['secure'],
    'httponly' => $params['httponly'],
    'samesite' => 'Strict',
]);
session_destroy();
portal_json(['ok' => true]);
