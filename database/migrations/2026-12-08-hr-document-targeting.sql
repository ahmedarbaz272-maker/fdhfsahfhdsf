-- Add optional per-employee targeting for HR document links.
-- NULL means the existing audience-wide visibility rules continue to apply.
ALTER TABLE `hr_documents`
  ADD COLUMN `target_user_id` BIGINT UNSIGNED DEFAULT NULL AFTER `audience`,
  ADD KEY `idx_hr_documents_target_status` (`target_user_id`, `status`),
  ADD CONSTRAINT `fk_hr_documents_target_user`
    FOREIGN KEY (`target_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;
