<?php

declare(strict_types=1);

/**
 * Return a shared PDO connection to the HR portal database.
 *
 * Configure credentials in database.local.php (not committed) or with the
 * DB_HOST, DB_NAME, DB_USER, and DB_PASS environment variables.
 */
function hr_portal_db(): PDO
{
    static $pdo = null;

    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $localConfigPath = __DIR__ . '/database.local.php';
    $localConfig = is_file($localConfigPath) ? require $localConfigPath : [];

    if (!is_array($localConfig)) {
        throw new RuntimeException('The local database configuration must return an array.');
    }

    $readSetting = static function (string $envName, string $configName, ?string $default = null) use ($localConfig): ?string {
        $environmentValue = getenv($envName);
        if ($environmentValue !== false && $environmentValue !== '') {
            return $environmentValue;
        }

        $configValue = $localConfig[$configName] ?? $default;
        return is_string($configValue) ? $configValue : null;
    };

    $host = $readSetting('DB_HOST', 'host', 'localhost');
    $database = $readSetting('DB_NAME', 'database', 'aurakare1_hr_portal');
    $username = $readSetting('DB_USER', 'username');
    $password = $readSetting('DB_PASS', 'password');
    $charset = $readSetting('DB_CHARSET', 'charset', 'utf8mb4');

    if ($host === null || $host === '' || $database === null || $database === ''
        || $username === null || $username === '' || $password === null || $password === '') {
        throw new RuntimeException(
            'Database settings are incomplete. Configure DB_HOST, DB_NAME, DB_USER, and DB_PASS in the server environment or config/database.local.php.'
        );
    }

    $dsn = sprintf('mysql:host=%s;dbname=%s;charset=%s', $host, $database, $charset ?? 'utf8mb4');

    try {
        $pdo = new PDO($dsn, $username, $password, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (PDOException $exception) {
        error_log('HR portal database connection failed: ' . $exception->getMessage());
        throw new RuntimeException(
            'Could not connect to the HR portal database. Check the private server-side database settings.'
        );
    }

    return $pdo;
}
