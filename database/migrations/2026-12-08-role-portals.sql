-- Add role-specific employee portals and identify the primary administrator.
-- Run once after the existing auth and HR migrations, with a database backup available.
ALTER TABLE `users`
  ADD COLUMN IF NOT EXISTS `is_primary_admin` TINYINT(1) NOT NULL DEFAULT 0 AFTER `role`;

ALTER TABLE `users`
  MODIFY COLUMN `role` ENUM('employee','admin','manager','supervisor','engineer','associate') NOT NULL DEFAULT 'associate';

UPDATE `users`
SET `role` = 'associate'
WHERE `role` = 'employee';

ALTER TABLE `users`
  MODIFY COLUMN `role` ENUM('admin','manager','supervisor','engineer','associate') NOT NULL DEFAULT 'associate';

UPDATE `users`
SET `is_primary_admin` = CASE
  WHEN `email` = 'ahmed.arbaz@aurakaresollutions.com' AND `role` = 'admin' THEN 1
  ELSE 0
END;

INSERT INTO `users` (`email`, `password_hash`, `role`, `is_primary_admin`, `status`)
VALUES ('ahmed.arbaz@aurakaresollutions.com', NULL, 'admin', 1, 'pending')
ON DUPLICATE KEY UPDATE
  `role` = 'admin',
  `is_primary_admin` = 1;
