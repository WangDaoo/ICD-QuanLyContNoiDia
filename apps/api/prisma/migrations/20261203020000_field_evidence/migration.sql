CREATE TABLE `field_evidence` (
  `id` CHAR(36) NOT NULL,
  `visit_id` CHAR(36) NOT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `target_id` CHAR(36) NOT NULL,
  `digest` CHAR(64) NOT NULL,
  `jpeg` MEDIUMBLOB NOT NULL,
  `actor_id` CHAR(36) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `field_evidence_visit_id_kind_target_id_key` (`visit_id`, `kind`, `target_id`),
  CONSTRAINT `field_evidence_visit_id_fkey` FOREIGN KEY (`visit_id`) REFERENCES `container_visit` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
