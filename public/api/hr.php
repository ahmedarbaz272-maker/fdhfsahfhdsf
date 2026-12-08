<?php

declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';
portal_start_session();

function hr_fail(string $message, int $status): never
{
    portal_json(['error' => $message], $status);
}

function hr_text(array $input, string $key, int $max, bool $required = true): string
{
    $value = $input[$key] ?? '';
    if (!is_string($value)) {
        hr_fail('Invalid ' . str_replace('_', ' ', $key) . '.', 422);
    }
    $value = trim($value);
    $length = function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
    if (($required && $value === '') || $length > $max) {
        hr_fail('Please provide a valid ' . str_replace('_', ' ', $key) . '.', 422);
    }
    return $value;
}

function hr_date(string $value, string $field): string
{
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('UTC'));
    if (!$date || $date->format('Y-m-d') !== $value) {
        hr_fail('Invalid ' . $field . ' date.', 422);
    }
    return $value;
}

function hr_datetime(string $value, string $field): string
{
    $date = DateTimeImmutable::createFromFormat('!Y-m-d\\TH:i', $value, new DateTimeZone('UTC'));
    if (!$date || $date->format('Y-m-d\\TH:i') !== $value) {
        hr_fail('Invalid ' . $field . ' date and time.', 422);
    }
    return $date->format('Y-m-d H:i:s');
}

function hr_enum(array $input, string $key, array $allowed): string
{
    $value = $input[$key] ?? null;
    if (!is_string($value) || !in_array($value, $allowed, true)) {
        hr_fail('Invalid ' . str_replace('_', ' ', $key) . '.', 422);
    }
    return $value;
}

function hr_optional_id(array $input, string $key = 'id'): ?int
{
    if (!array_key_exists($key, $input) || $input[$key] === '' || $input[$key] === null) {
        return null;
    }
    $id = filter_var($input[$key], FILTER_VALIDATE_INT);
    if ($id === false || $id < 1) {
        hr_fail('Invalid record ID.', 422);
    }
    return (int) $id;
}

function hr_rows(PDO $db, string $sql, array $params = []): array
{
    $statement = $db->prepare($sql);
    $statement->execute($params);
    return $statement->fetchAll();
}

function hr_audit(PDO $db, int $actorId, string $action, string $subjectType, ?int $subjectId, ?int $targetUserId, string $summary): void
{
    $statement = $db->prepare('INSERT INTO hr_activity_log (actor_user_id, target_user_id, action, subject_type, subject_id, summary, created_at) VALUES (:actor, :target, :action, :subject_type, :subject_id, :summary, UTC_TIMESTAMP())');
    $statement->execute(['actor' => $actorId, 'target' => $targetUserId, 'action' => $action, 'subject_type' => $subjectType, 'subject_id' => $subjectId, 'summary' => $summary]);
}

function hr_admin(array $user): void
{
    if (($user['role'] ?? '') !== 'admin') {
        hr_fail('Administrator access required.', 403);
    }
}

function hr_normalize_input(array $input, string $action): array
{
    $aliases = [
        'leave_create' => ['leave_type' => 'leaveType', 'start_date' => 'startDate', 'end_date' => 'endDate'],
        'leave_decide' => ['id' => 'requestId', 'decision_note' => 'reviewNote'],
        'performance_save' => ['user_id' => 'userId', 'report_month' => 'month', 'manager_comments' => 'managerComments'],
        'performance_ack' => ['id' => 'reportId'],
        'announcement_save' => ['published_at' => 'publishAt', 'expires_at' => 'expiresAt'],
        'event_save' => ['starts_at' => 'eventAt', 'ends_at' => 'endsAt'],
        'profile_save' => ['user_id' => 'userId', 'first_name' => 'firstName', 'last_name' => 'lastName', 'job_title' => 'jobTitle', 'hire_date' => 'hireDate'],
        'employee_disable' => ['user_id' => 'userId'],
        'employee_remove' => ['user_id' => 'userId'],
        'employee_restore' => ['user_id' => 'userId'],
    ];
    foreach ($aliases[$action] ?? [] as $target => $source) {
        if (!array_key_exists($target, $input) && array_key_exists($source, $input)) {
            $input[$target] = $input[$source];
        }
    }
    return $input;
}

function hr_optional_datetime(array $input, string $key, string $field): ?string
{
    if (!isset($input[$key]) || $input[$key] === '') {
        return null;
    }
    return hr_datetime(hr_text($input, $key, 16), $field);
}

function hr_request_input(): array
{
    $contentType = strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? ''));
    if (str_starts_with($contentType, 'multipart/form-data')) {
        return is_array($_POST) ? $_POST : [];
    }
    return portal_input();
}

function hr_document_storage_dir(): string
{
    $privateRoot = getenv('HR_PORTAL_PRIVATE_ROOT');
    if (!is_string($privateRoot) || $privateRoot === '') {
        $localProjectRoot = dirname(__DIR__, 2);
        $privateRoot = is_file($localProjectRoot . '/app/bootstrap.php')
            ? $localProjectRoot
            : dirname($localProjectRoot) . '/hr-portal-private';
    }
    return rtrim($privateRoot, DIRECTORY_SEPARATOR) . '/uploads/documents';
}

function hr_document_files(int $documentId): array
{
    $files = glob(hr_document_storage_dir() . '/' . $documentId . '.*');
    return is_array($files) ? $files : [];
}

function hr_uploaded_document(array $files, string $field = 'document_file'): ?array
{
    $file = $files[$field] ?? null;
    if (!is_array($file) || (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
        return null;
    }
    if ((int) ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file((string) ($file['tmp_name'] ?? ''))) {
        hr_fail('The document upload could not be completed.', 422);
    }
    if ((int) ($file['size'] ?? 0) < 1 || (int) $file['size'] > 10 * 1024 * 1024) {
        hr_fail('Documents must be smaller than 10 MB.', 422);
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file((string) $file['tmp_name']);
    $allowed = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg'];
    if (!isset($allowed[$mime])) {
        hr_fail('Only JPG, JPEG, and PDF documents are supported.', 422);
    }
    return ['tmp_name' => (string) $file['tmp_name'], 'extension' => $allowed[$mime], 'mime' => $mime];
}

try {
    $user = portal_require_user();
    $db = portal_db();
    $isAdmin = $user['role'] === 'admin';
    $uid = (int) $user['id'];

    if (strtoupper($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
        $profileStmt = $db->prepare('SELECT user_id, employee_code, first_name, last_name, department, job_title, phone, hire_date FROM employee_profiles WHERE user_id = :id');
        $profileStmt->execute(['id' => $uid]);
        $profile = $profileStmt->fetch() ?: null;
        if ($profile !== null) {
            $profile['user_id'] = (int) $profile['user_id'];
        }

        $employees = $isAdmin ? hr_rows($db,
            "SELECT u.id, u.email, u.role, u.status, p.employee_code, p.first_name, p.last_name, p.department, p.job_title, p.phone, p.hire_date FROM users u LEFT JOIN employee_profiles p ON p.user_id = u.id WHERE u.role IN ('manager','supervisor','engineer','associate') AND u.status IN ('active', 'pending') ORDER BY (u.status = 'active') DESC, p.last_name, p.first_name, u.email") : [];
        $removedEmployees = $isAdmin ? hr_rows($db,
            "SELECT u.id, u.email, u.role, u.status, p.employee_code, p.first_name, p.last_name, p.department, p.job_title, p.phone, p.hire_date FROM users u LEFT JOIN employee_profiles p ON p.user_id = u.id WHERE u.role IN ('manager','supervisor','engineer','associate') AND u.status = 'disabled' ORDER BY p.last_name, p.first_name, u.email") : [];

        $whereAttendance = $isAdmin ? '' : ' WHERE a.user_id = ?';
        $whereLeaves = $isAdmin ? '' : ' WHERE l.user_id = ?';
        $whereReports = $isAdmin ? '' : ' WHERE r.user_id = ?';
        $leaveOrder = $isAdmin
            ? " ORDER BY (l.status = 'pending') DESC, l.created_at DESC, l.id DESC"
            : ' ORDER BY l.created_at DESC, l.id DESC';
        $scopeParams = $isAdmin ? [] : [$uid];

        $attendance = hr_rows($db,
            'SELECT a.id, a.user_id, a.work_day AS work_date, a.check_in_at, a.check_out_at, u.email, p.first_name, p.last_name, p.department, p.job_title FROM hr_attendance a JOIN users u ON u.id = a.user_id LEFT JOIN employee_profiles p ON p.user_id = a.user_id' . $whereAttendance . ' ORDER BY a.check_in_at DESC LIMIT 250',
            $scopeParams);
        $leaves = hr_rows($db,
            'SELECT l.id, l.user_id, l.leave_type, l.start_date, l.end_date, l.reason, l.status, l.decided_by, l.decision_note, l.decided_at, l.created_at, u.email, p.first_name, p.last_name, p.department FROM hr_leaves l JOIN users u ON u.id = l.user_id LEFT JOIN employee_profiles p ON p.user_id = l.user_id' . $whereLeaves . $leaveOrder . ' LIMIT 250',
            $scopeParams);
        $performance = hr_rows($db,
            'SELECT r.id, r.user_id, r.report_month, r.rating, r.summary, r.goals, r.manager_comments, r.created_by, r.acknowledged_at, r.created_at, r.updated_at, u.email, p.first_name, p.last_name, p.department FROM hr_performance_reports r JOIN users u ON u.id = r.user_id LEFT JOIN employee_profiles p ON p.user_id = r.user_id' . $whereReports . ' ORDER BY r.report_month DESC LIMIT 120',
            $scopeParams);

        foreach (['attendance', 'leaves', 'performance'] as $key) {
            foreach ($$key as &$row) {
                foreach (['id', 'user_id', 'rating', 'decided_by', 'created_by'] as $number) {
                    if (isset($row[$number])) {
                        $row[$number] = (int) $row[$number];
                    }
                }
            }
            unset($row);
        }

        $todayStatement = $db->prepare('SELECT id, user_id, work_day AS work_date, check_in_at, check_out_at FROM hr_attendance WHERE user_id = :uid AND work_day = UTC_DATE() LIMIT 1');
        $todayStatement->execute(['uid' => $uid]);
        $todayAttendance = $todayStatement->fetch() ?: null;
        if ($todayAttendance) {
            $todayAttendance['id'] = (int) $todayAttendance['id'];
            $todayAttendance['user_id'] = (int) $todayAttendance['user_id'];
        }

        $audience = $isAdmin ? ['all', 'admin', 'employee'] : ['all', 'employee'];
        $placeholders = implode(',', array_fill(0, count($audience), '?'));
        $publishedAnnouncements = $isAdmin ? '' : " AND status = 'published' AND (published_at IS NULL OR published_at <= UTC_TIMESTAMP()) AND (expires_at IS NULL OR expires_at >= UTC_TIMESTAMP())";
        $published = $isAdmin ? '' : " AND status = 'published'";
        $announcements = hr_rows($db,
            "SELECT id, title, body, audience, status, published_at, expires_at, created_at FROM hr_announcements WHERE audience IN ($placeholders)$publishedAnnouncements ORDER BY COALESCE(published_at, created_at) DESC LIMIT 100",
            $audience);
        $events = hr_rows($db,
            "SELECT id, title, description, starts_at, ends_at, location, audience, status, created_at FROM hr_events WHERE audience IN ($placeholders)$published ORDER BY starts_at DESC LIMIT 100",
            $audience);
        if ($isAdmin) {
            $documents = hr_rows($db,
                "SELECT d.id, d.title, d.category, d.url, d.description, d.audience, d.target_user_id, d.status, d.created_at, COALESCE(NULLIF(TRIM(CONCAT_WS(' ', p.first_name, p.last_name)), ''), u.email, '—') AS target_name FROM hr_documents d LEFT JOIN users u ON u.id = d.target_user_id LEFT JOIN employee_profiles p ON p.user_id = u.id ORDER BY d.created_at DESC LIMIT 100");
        } else {
            $documents = hr_rows($db,
                "SELECT id, title, category, url, description, audience, status, created_at FROM hr_documents WHERE status = 'published' AND ((target_user_id = :uid AND audience = 'employee') OR (target_user_id IS NULL AND audience IN ('all','employee'))) ORDER BY created_at DESC LIMIT 100",
                ['uid' => $uid]);
        }
        $activity = $isAdmin ? hr_rows($db,
            "SELECT a.id, a.actor_user_id, a.target_user_id, a.action, a.subject_type, a.subject_id, a.summary, a.created_at, COALESCE(NULLIF(TRIM(CONCAT_WS(' ', ap.first_name, ap.last_name)), ''), au.email, 'Former user') AS actor_name, COALESCE(NULLIF(TRIM(CONCAT_WS(' ', tp.first_name, tp.last_name)), ''), tu.email, '—') AS target_name FROM hr_activity_log a LEFT JOIN users au ON au.id = a.actor_user_id LEFT JOIN employee_profiles ap ON ap.user_id = au.id LEFT JOIN users tu ON tu.id = a.target_user_id LEFT JOIN employee_profiles tp ON tp.user_id = tu.id ORDER BY a.created_at DESC, a.id DESC LIMIT 250") : [];
        foreach (['announcements', 'events', 'documents'] as $key) {
            foreach ($$key as &$row) {
                $row['id'] = (int) $row['id'];
                if (isset($row['target_user_id'])) {
                    $row['target_user_id'] = (int) $row['target_user_id'];
                }
            }
            unset($row);
        }
        foreach ($activity as &$row) {
            foreach (['id', 'actor_user_id', 'target_user_id', 'subject_id'] as $number) {
                if (isset($row[$number])) {
                    $row[$number] = (int) $row[$number];
                }
            }
        }
        unset($row);

        if ($isAdmin) {
            $attendanceTodayCount = (int) $db->query('SELECT COUNT(*) FROM hr_attendance WHERE work_day = UTC_DATE()')->fetchColumn();
        } else {
            $countStatement = $db->prepare('SELECT COUNT(*) FROM hr_attendance WHERE user_id = :uid AND work_day = UTC_DATE()');
            $countStatement->execute(['uid' => $uid]);
            $attendanceTodayCount = (int) $countStatement->fetchColumn();
        }
        $stats = [
            'employees' => $isAdmin ? count(array_filter($employees, static fn(array $employee): bool => ($employee['status'] ?? '') === 'active')) : 0,
            'attendanceToday' => $attendanceTodayCount,
            'pendingLeaves' => $isAdmin ? (int) $db->query("SELECT COUNT(*) FROM hr_leaves WHERE status = 'pending'")->fetchColumn() : count(array_filter($leaves, static fn(array $row): bool => $row['status'] === 'pending')),
            'reports' => count($performance),
            'documents' => count(array_filter($documents, static fn(array $row): bool => ($row['status'] ?? '') === 'published')),
            'notices' => count(array_filter($announcements, static fn(array $row): bool => ($row['status'] ?? '') === 'published')),
            'upcomingEvents' => count(array_filter($events, static fn(array $row): bool => ($row['status'] ?? '') === 'published' && ($row['starts_at'] ?? '') >= gmdate('Y-m-d H:i:s'))),
        ];

        portal_json([
            'user' => ['id' => $uid, 'email' => $user['email'], 'role' => $user['role']],
            'stats' => $stats,
            'profile' => $profile,
            'employees' => $employees,
            'removedEmployees' => $removedEmployees,
            'attendance' => $attendance,
            'todayAttendance' => $todayAttendance,
            'leaves' => $leaves,
            'performance' => $performance,
            'announcements' => $announcements,
            'events' => $events,
            'documents' => $documents,
            'activity' => $activity,
        ]);
    }

    portal_method('POST');
    portal_require_csrf();
    $input = hr_request_input();
    $action = hr_enum($input, 'action', ['clock_in', 'clock_out', 'leave_create', 'leave_decide', 'performance_save', 'performance_ack', 'announcement_save', 'event_save', 'document_save', 'document_delete', 'profile_save', 'employee_disable', 'employee_remove', 'employee_restore']);
    $input = hr_normalize_input($input, $action);
    $db->beginTransaction();

    switch ($action) {
        case 'clock_in':
            try {
                $statement = $db->prepare('INSERT INTO hr_attendance (user_id, check_in_at) VALUES (:uid, UTC_TIMESTAMP())');
                $statement->execute(['uid' => $uid]);
            } catch (PDOException $exception) {
                if ((string) $exception->getCode() === '23000') {
                    hr_fail('You have already checked in today.', 409);
                }
                throw $exception;
            }
            $recordId = (int) $db->lastInsertId();
            hr_audit($db, $uid, 'attendance_check_in', 'attendance', $recordId, $uid, 'Attendance check-in recorded');
            $db->commit();
            portal_json(['ok' => true, 'id' => $recordId], 201);

        case 'clock_out':
            $attendanceLookup = $db->prepare('SELECT id FROM hr_attendance WHERE user_id = :uid AND work_day = UTC_DATE() AND check_out_at IS NULL LIMIT 1');
            $attendanceLookup->execute(['uid' => $uid]);
            $attendanceId = $attendanceLookup->fetchColumn();
            $statement = $db->prepare('UPDATE hr_attendance SET check_out_at = UTC_TIMESTAMP() WHERE user_id = :uid AND work_day = UTC_DATE() AND check_out_at IS NULL LIMIT 1');
            $statement->execute(['uid' => $uid]);
            if ($statement->rowCount() !== 1) {
                hr_fail('No open check-in was found for today.', 409);
            }
            hr_audit($db, $uid, 'attendance_check_out', 'attendance', $attendanceId ? (int) $attendanceId : null, $uid, 'Attendance check-out recorded');
            $db->commit();
            portal_json(['ok' => true]);

        case 'leave_create':
            $type = hr_enum($input, 'leave_type', ['annual', 'sick', 'personal', 'unpaid', 'other']);
            $start = hr_date(hr_text($input, 'start_date', 10), 'start');
            $end = hr_date(hr_text($input, 'end_date', 10), 'end');
            if ($end < $start) {
                hr_fail('End date must be on or after start date.', 422);
            }
            $reason = hr_text($input, 'reason', 1000);
            $statement = $db->prepare('INSERT INTO hr_leaves (user_id, leave_type, start_date, end_date, reason) VALUES (:uid, :type, :start, :end, :reason)');
            $statement->execute(['uid' => $uid, 'type' => $type, 'start' => $start, 'end' => $end, 'reason' => $reason]);
            $leaveId = (int) $db->lastInsertId();
            hr_audit($db, $uid, 'leave_submitted', 'leave', $leaveId, $uid, 'Leave request submitted');
            $db->commit();
            portal_json(['ok' => true, 'id' => $leaveId], 201);

        case 'leave_decide':
            hr_admin($user);
            $id = filter_var($input['id'] ?? null, FILTER_VALIDATE_INT);
            if ($id === false || $id === null || $id < 1) {
                hr_fail('Invalid leave request.', 422);
            }
            $targetLookup = $db->prepare("SELECT user_id FROM hr_leaves WHERE id = :id AND status = 'pending'");
            $targetLookup->execute(['id' => (int) $id]);
            $targetUserId = $targetLookup->fetchColumn();
            if ($targetUserId === false) {
                hr_fail('Pending leave request not found.', 404);
            }
            $status = hr_enum($input, 'status', ['approved', 'rejected']);
            $note = hr_text($input, 'decision_note', 1000, false);
            $statement = $db->prepare("UPDATE hr_leaves SET status = :status, decided_by = :admin, decision_note = :note, decided_at = UTC_TIMESTAMP() WHERE id = :id AND status = 'pending'");
            $statement->execute(['status' => $status, 'admin' => $uid, 'note' => $note ?: null, 'id' => (int) $id]);
            if ($statement->rowCount() !== 1) {
                hr_fail('Pending leave request not found.', 404);
            }
            hr_audit($db, $uid, 'leave_' . $status, 'leave', (int) $id, (int) $targetUserId, 'Leave request ' . $status);
            $db->commit();
            portal_json(['ok' => true]);

        case 'performance_save':
            hr_admin($user);
            $target = filter_var($input['user_id'] ?? null, FILTER_VALIDATE_INT);
            if ($target === false || $target === null || $target < 1) {
                hr_fail('Invalid employee.', 422);
            }
            $monthInput = hr_text($input, 'report_month', 10);
            if (preg_match('/^\\d{4}-\\d{2}$/', $monthInput) === 1) {
                $monthInput .= '-01';
            }
            $month = hr_date($monthInput, 'report month');
            if (substr($month, 8, 2) !== '01') {
                hr_fail('Report month must be the first day of a month.', 422);
            }
            $rating = filter_var($input['rating'] ?? null, FILTER_VALIDATE_INT);
            if ($rating === false || $rating === null || $rating < 1 || $rating > 5) {
                hr_fail('Rating must be from 1 to 5.', 422);
            }
            $summary = hr_text($input, 'summary', 10000);
            $goals = hr_text($input, 'goals', 10000);
            $comments = hr_text($input, 'manager_comments', 10000);
            $employee = $db->prepare("SELECT id FROM users WHERE id = :id AND role IN ('manager','supervisor','engineer','associate') AND status = 'active'");
            $employee->execute(['id' => (int) $target]);
            if (!$employee->fetch()) {
                hr_fail('Employee not found.', 404);
            }
            $statement = $db->prepare('INSERT INTO hr_performance_reports (user_id, report_month, rating, summary, goals, manager_comments, created_by) VALUES (:user, :month, :rating, :summary, :goals, :comments, :admin) ON DUPLICATE KEY UPDATE rating = VALUES(rating), summary = VALUES(summary), goals = VALUES(goals), manager_comments = VALUES(manager_comments), created_by = VALUES(created_by), acknowledged_at = NULL');
            $statement->execute(['user' => (int) $target, 'month' => $month, 'rating' => (int) $rating, 'summary' => $summary, 'goals' => $goals, 'comments' => $comments, 'admin' => $uid]);
            $reportLookup = $db->prepare('SELECT id FROM hr_performance_reports WHERE user_id = :user AND report_month = :month');
            $reportLookup->execute(['user' => (int) $target, 'month' => $month]);
            hr_audit($db, $uid, 'performance_report_saved', 'performance_report', (int) $reportLookup->fetchColumn(), (int) $target, 'Monthly performance report saved');
            $db->commit();
            portal_json(['ok' => true]);

        case 'performance_ack':
            $id = filter_var($input['id'] ?? null, FILTER_VALIDATE_INT);
            if ($id === false || $id === null || $id < 1) {
                hr_fail('Invalid performance report.', 422);
            }
            $statement = $db->prepare('UPDATE hr_performance_reports SET acknowledged_at = UTC_TIMESTAMP() WHERE id = :id AND user_id = :uid AND acknowledged_at IS NULL');
            $statement->execute(['id' => (int) $id, 'uid' => $uid]);
            if ($statement->rowCount() !== 1) {
                hr_fail('Your unacknowledged report was not found.', 404);
            }
            hr_audit($db, $uid, 'performance_acknowledged', 'performance_report', (int) $id, $uid, 'Monthly report receipt acknowledged');
            $db->commit();
            portal_json(['ok' => true]);

        case 'announcement_save':
            hr_admin($user);
            $id = hr_optional_id($input);
            $title = hr_text($input, 'title', 200);
            $body = hr_text($input, 'body', 20000);
            $audience = hr_enum($input, 'audience', ['all', 'admin', 'employee']);
            $status = hr_enum($input, 'status', ['draft', 'published']);
            $publishedAt = $status === 'published' ? (hr_optional_datetime($input, 'published_at', 'publish') ?? (string) $db->query('SELECT UTC_TIMESTAMP()')->fetchColumn()) : null;
            $expiresAt = hr_optional_datetime($input, 'expires_at', 'expiry');
            if ($publishedAt !== null && $expiresAt !== null && $expiresAt < $publishedAt) {
                hr_fail('Expiry must not precede publication.', 422);
            }
            if ($id !== null) {
                $statement = $db->prepare('UPDATE hr_announcements SET title = :title, body = :body, audience = :audience, status = :status, published_at = :published, expires_at = :expires WHERE id = :id');
                $statement->execute(['title' => $title, 'body' => $body, 'audience' => $audience, 'status' => $status, 'published' => $publishedAt, 'expires' => $expiresAt, 'id' => (int) $id]);
                if ($statement->rowCount() === 0) {
                    $check = $db->prepare('SELECT id FROM hr_announcements WHERE id = :id');
                    $check->execute(['id' => (int) $id]);
                    if (!$check->fetch()) {
                        hr_fail('Notice not found.', 404);
                    }
                }
            } else {
                $statement = $db->prepare('INSERT INTO hr_announcements (title, body, audience, status, published_at, expires_at, created_by) VALUES (:title, :body, :audience, :status, :published, :expires, :uid)');
                $statement->execute(['title' => $title, 'body' => $body, 'audience' => $audience, 'status' => $status, 'published' => $publishedAt, 'expires' => $expiresAt, 'uid' => $uid]);
                $id = (int) $db->lastInsertId();
            }
            hr_audit($db, $uid, 'announcement_saved', 'announcement', (int) $id, null, 'Notice saved');
            $db->commit();
            portal_json(['ok' => true, 'id' => (int) $id]);

        case 'event_save':
            hr_admin($user);
            $id = hr_optional_id($input);
            $title = hr_text($input, 'title', 200);
            $description = hr_text($input, 'description', 20000, false);
            $starts = hr_datetime(hr_text($input, 'starts_at', 16), 'start');
            $ends = hr_optional_datetime($input, 'ends_at', 'end');
            if ($ends !== null && $ends < $starts) {
                hr_fail('End must not precede start.', 422);
            }
            $location = hr_text($input, 'location', 200, false);
            $audience = hr_enum($input, 'audience', ['all', 'admin', 'employee']);
            $status = hr_enum($input, 'status', ['draft', 'published']);
            if ($id !== null) {
                $statement = $db->prepare('UPDATE hr_events SET title = :title, description = :description, starts_at = :starts, ends_at = :ends, location = :location, audience = :audience, status = :status WHERE id = :id');
                $statement->execute(['title' => $title, 'description' => $description, 'starts' => $starts, 'ends' => $ends, 'location' => $location ?: null, 'audience' => $audience, 'status' => $status, 'id' => (int) $id]);
                if ($statement->rowCount() === 0) {
                    $check = $db->prepare('SELECT id FROM hr_events WHERE id = :id');
                    $check->execute(['id' => (int) $id]);
                    if (!$check->fetch()) {
                        hr_fail('Event not found.', 404);
                    }
                }
            } else {
                $statement = $db->prepare('INSERT INTO hr_events (title, description, starts_at, ends_at, location, audience, status, created_by) VALUES (:title, :description, :starts, :ends, :location, :audience, :status, :uid)');
                $statement->execute(['title' => $title, 'description' => $description, 'starts' => $starts, 'ends' => $ends, 'location' => $location ?: null, 'audience' => $audience, 'status' => $status, 'uid' => $uid]);
                $id = (int) $db->lastInsertId();
            }
            hr_audit($db, $uid, 'event_saved', 'event', (int) $id, null, 'Company event saved');
            $db->commit();
            portal_json(['ok' => true, 'id' => (int) $id]);

        case 'document_save':
            hr_admin($user);
            $id = hr_optional_id($input);
            $title = hr_text($input, 'title', 200);
            $category = hr_text($input, 'category', 100);
            $uploaded = hr_uploaded_document($_FILES);
            $urlInput = hr_text($input, 'url', 2048, false);
            if ($uploaded === null && $urlInput === '' && $id === null) {
                hr_fail('Provide an HTTPS document link or upload a JPG, JPEG, or PDF file.', 422);
            }
            if ($uploaded === null && $urlInput !== '') {
                $parts = parse_url($urlInput);
                if (!filter_var($urlInput, FILTER_VALIDATE_URL) || !is_array($parts) || strtolower((string) ($parts['scheme'] ?? '')) !== 'https' || empty($parts['host']) || isset($parts['user']) || isset($parts['pass'])) {
                    hr_fail('Document URL must be a valid HTTPS link.', 422);
                }
            }
            $description = hr_text($input, 'description', 1000, false);
            if (array_key_exists('scope', $input)) {
                $scope = hr_enum($input, 'scope', ['all', 'admin', 'employee', 'individual']);
                $targetUserId = hr_optional_id($input, 'target_user_id');
                if ($scope === 'individual' && $targetUserId === null) {
                    hr_fail('Choose an employee for an individual document.', 422);
                }
                if ($scope !== 'individual' && $targetUserId !== null) {
                    hr_fail('An employee recipient is allowed only for an individual document.', 422);
                }
                $audience = $scope === 'individual' ? 'employee' : $scope;
            } else {
                $audience = hr_enum($input, 'audience', ['all', 'admin', 'employee']);
                $targetUserId = hr_optional_id($input, 'target_user_id');
                if ($targetUserId !== null && $audience !== 'employee') {
                    hr_fail('An employee recipient is allowed only for employee documents.', 422);
                }
            }
            if ($targetUserId !== null) {
                $employeeCheck = $db->prepare("SELECT id FROM users WHERE id = :id AND role IN ('manager','supervisor','engineer','associate') AND status = 'active' LIMIT 1");
                $employeeCheck->execute(['id' => $targetUserId]);
                if (!$employeeCheck->fetchColumn()) {
                    hr_fail('Choose an active employee account.', 422);
                }
            }
            $status = hr_enum($input, 'status', ['draft', 'published']);
            $oldFiles = [];
            if ($id !== null) {
                $existing = $db->prepare('SELECT id, url FROM hr_documents WHERE id = :id LIMIT 1');
                $existing->execute(['id' => (int) $id]);
                $existingDocument = $existing->fetch();
                if (!is_array($existingDocument)) {
                    hr_fail('Document not found.', 404);
                }
                $oldFiles = hr_document_files((int) $id);
                $url = $uploaded !== null ? '' : ($urlInput !== '' ? $urlInput : (string) $existingDocument['url']);
                $statement = $db->prepare('UPDATE hr_documents SET title = :title, category = :category, url = :url, description = :description, audience = :audience, target_user_id = :target_user_id, status = :status WHERE id = :id');
                $statement->execute(['title' => $title, 'category' => $category, 'url' => $url, 'description' => $description ?: null, 'audience' => $audience, 'target_user_id' => $targetUserId, 'status' => $status, 'id' => (int) $id]);
            } else {
                $statement = $db->prepare('INSERT INTO hr_documents (title, category, url, description, audience, target_user_id, status, created_by) VALUES (:title, :category, :url, :description, :audience, :target_user_id, :status, :uid)');
                $statement->execute(['title' => $title, 'category' => $category, 'url' => $uploaded !== null ? '' : $urlInput, 'description' => $description ?: null, 'audience' => $audience, 'target_user_id' => $targetUserId, 'status' => $status, 'uid' => $uid]);
                $id = (int) $db->lastInsertId();
            }
            if ($uploaded !== null) {
                $storageDir = hr_document_storage_dir();
                if (!is_dir($storageDir) && !mkdir($storageDir, 0750, true) && !is_dir($storageDir)) {
                    hr_fail('The document storage folder is not writable.', 500);
                }
                $destination = $storageDir . '/' . (int) $id . '.' . $uploaded['extension'];
                if (!move_uploaded_file($uploaded['tmp_name'], $destination)) {
                    hr_fail('The uploaded document could not be stored.', 500);
                }
                $documentUrl = portal_mount_path() . '/api/document.php?id=' . (int) $id;
                $urlUpdate = $db->prepare('UPDATE hr_documents SET url = :url WHERE id = :id');
                $urlUpdate->execute(['url' => $documentUrl, 'id' => (int) $id]);
                foreach ($oldFiles as $oldFile) {
                    if ($oldFile !== $destination) {
                        @unlink($oldFile);
                    }
                }
            } elseif ($oldFiles !== [] && $urlInput !== '') {
                foreach ($oldFiles as $oldFile) {
                    @unlink($oldFile);
                }
            }
            $summary = $uploaded !== null ? 'Document file saved' : 'Shared document link saved';
            if ($targetUserId !== null) {
                $summary = $uploaded !== null ? 'Document file assigned to an individual employee' : 'Document link assigned to an individual employee';
            }
            hr_audit($db, $uid, 'document_saved', 'document', (int) $id, $targetUserId, $summary);
            $db->commit();
            portal_json(['ok' => true, 'id' => (int) $id]);

        case 'document_delete':
            hr_admin($user);
            $id = hr_optional_id($input);
            if ($id === null) {
                hr_fail('Invalid document ID.', 422);
            }
            $lookup = $db->prepare('SELECT id, title, target_user_id FROM hr_documents WHERE id = :id LIMIT 1');
            $lookup->execute(['id' => (int) $id]);
            $document = $lookup->fetch();
            if (!is_array($document)) {
                hr_fail('Document not found.', 404);
            }
            $delete = $db->prepare('DELETE FROM hr_documents WHERE id = :id');
            $delete->execute(['id' => (int) $id]);
            hr_audit($db, $uid, 'document_deleted', 'document', (int) $id, $document['target_user_id'] !== null ? (int) $document['target_user_id'] : null, 'Document deleted: ' . (string) $document['title']);
            $db->commit();
            foreach (hr_document_files((int) $id) as $file) {
                @unlink($file);
            }
            portal_json(['ok' => true, 'message' => 'Document deleted.']);

        case 'profile_save':
            hr_admin($user);
            $target = filter_var($input['user_id'] ?? null, FILTER_VALIDATE_INT);
            if ($target === false || $target === null || $target < 1) {
                hr_fail('Invalid employee.', 422);
            }
            $fields = [
                'employee_code' => hr_text($input, 'employee_code', 50, false),
                'first_name' => hr_text($input, 'first_name', 100, false),
                'last_name' => hr_text($input, 'last_name', 100, false),
                'department' => hr_text($input, 'department', 120, false),
                'job_title' => hr_text($input, 'job_title', 120, false),
                'phone' => hr_text($input, 'phone', 40, false),
            ];
            $email = strtolower(hr_text($input, 'email', 254));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                hr_fail('Enter a valid employee email address.', 422);
            }
            $hireDate = isset($input['hire_date']) && $input['hire_date'] !== '' ? hr_date(hr_text($input, 'hire_date', 10), 'hire') : null;
            $employee = $db->prepare("SELECT id FROM users WHERE id = :id AND role IN ('manager','supervisor','engineer','associate')");
            $employee->execute(['id' => (int) $target]);
            if (!$employee->fetch()) {
                hr_fail('Employee not found.', 404);
            }
            try {
                $emailUpdate = $db->prepare("UPDATE users SET email = :email WHERE id = :id AND role IN ('manager','supervisor','engineer','associate')");
                $emailUpdate->execute(['email' => $email, 'id' => (int) $target]);
            } catch (PDOException $exception) {
                if ((string) $exception->getCode() === '23000') {
                    hr_fail('That email address is already assigned to another account.', 409);
                }
                throw $exception;
            }
            $statement = $db->prepare('INSERT INTO employee_profiles (user_id, employee_code, first_name, last_name, department, job_title, phone, hire_date) VALUES (:uid, :employee_code, :first_name, :last_name, :department, :job_title, :phone, :hire_date) ON DUPLICATE KEY UPDATE employee_code = VALUES(employee_code), first_name = VALUES(first_name), last_name = VALUES(last_name), department = VALUES(department), job_title = VALUES(job_title), phone = VALUES(phone), hire_date = VALUES(hire_date)');
            $statement->execute(['uid' => (int) $target] + $fields + ['hire_date' => $hireDate]);
            hr_audit($db, $uid, 'employee_profile_saved', 'employee_profile', null, (int) $target, 'Employee profile updated');
            $db->commit();
            portal_json(['ok' => true]);

        case 'employee_disable':
            hr_admin($user);
            $target = filter_var($input['user_id'] ?? null, FILTER_VALIDATE_INT);
            if ($target === false || $target === null || $target < 1) {
                hr_fail('Invalid employee.', 422);
            }
            $disable = $db->prepare("UPDATE users SET status = 'disabled', auth_version = auth_version + 1 WHERE id = :id AND role IN ('manager','supervisor','engineer','associate') AND status IN ('active', 'pending')");
            $disable->execute(['id' => (int) $target]);
            if ($disable->rowCount() !== 1) {
                hr_fail('Employee account was not found in the active or pending list.', 404);
            }
            $invalidateLinks = $db->prepare('UPDATE account_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = :id AND used_at IS NULL');
            $invalidateLinks->execute(['id' => (int) $target]);
            hr_audit($db, $uid, 'employee_access_disabled', 'employee_account', (int) $target, (int) $target, 'Employee portal access disabled; account and HR records retained');
            $db->commit();
            portal_json(['ok' => true, 'message' => 'Employee access disabled. The account and HR records have been retained.']);

        case 'employee_remove':
            hr_admin($user);
            $target = filter_var($input['user_id'] ?? null, FILTER_VALIDATE_INT);
            if ($target === false || $target === null || $target < 1) {
                hr_fail('Invalid employee.', 422);
            }
            $employeeLookup = $db->prepare("SELECT u.id, u.email, COALESCE(NULLIF(TRIM(CONCAT_WS(' ', p.first_name, p.last_name)), ''), u.email) AS display_name FROM users u LEFT JOIN employee_profiles p ON p.user_id = u.id WHERE u.id = :id AND u.role IN ('manager','supervisor','engineer','associate') AND u.status = 'disabled' LIMIT 1");
            $employeeLookup->execute(['id' => (int) $target]);
            $employee = $employeeLookup->fetch();
            if (!is_array($employee)) {
                hr_fail('Only a disabled employee account can be permanently removed.', 409);
            }
            hr_audit($db, $uid, 'employee_permanently_removed', 'employee_account', (int) $target, (int) $target, 'Employee account permanently removed: ' . (string) $employee['display_name'] . ' (' . (string) $employee['email'] . ')');
            $delete = $db->prepare("DELETE FROM users WHERE id = :id AND role IN ('manager','supervisor','engineer','associate') AND status = 'disabled'");
            $delete->execute(['id' => (int) $target]);
            if ($delete->rowCount() !== 1) {
                hr_fail('The disabled employee account could not be permanently removed.', 409);
            }
            $db->commit();
            portal_json(['ok' => true, 'message' => 'Employee account and associated HR records were permanently removed.']);

        case 'employee_restore':
            hr_admin($user);
            $target = filter_var($input['user_id'] ?? null, FILTER_VALIDATE_INT);
            if ($target === false || $target === null || $target < 1) {
                hr_fail('Invalid employee.', 422);
            }
            $restore = $db->prepare("UPDATE users SET status = CASE WHEN password_hash IS NOT NULL AND email_verified_at IS NOT NULL THEN 'active' ELSE 'pending' END, auth_version = auth_version + 1 WHERE id = :id AND role IN ('manager','supervisor','engineer','associate') AND status = 'disabled'");
            $restore->execute(['id' => (int) $target]);
            if ($restore->rowCount() !== 1) {
                hr_fail('Removed employee account was not found.', 404);
            }
            hr_audit($db, $uid, 'employee_restored_to_directory', 'employee_account', (int) $target, (int) $target, 'Employee restored to directory; HR records retained');
            $db->commit();
            portal_json(['ok' => true, 'message' => 'Employee restored to the directory.']);
    }
} catch (Throwable $exception) {
    if (isset($db) && $db instanceof PDO && $db->inTransaction()) {
        $db->rollBack();
    }
    portal_log_error($exception);
    portal_json(['error' => 'The portal could not complete this request.'], 500);
}
