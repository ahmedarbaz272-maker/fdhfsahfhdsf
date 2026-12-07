<?php

declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';
portal_start_session();
portal_method('GET');
portal_json(['csrfToken' => portal_csrf_token()]);
