-- AlterTable: add direction and release_order_id to truck_appointment
ALTER TABLE `truck_appointment`
    ADD COLUMN `direction` ENUM('IN', 'OUT') NOT NULL DEFAULT 'IN',
    ADD COLUMN `release_order_id` CHAR(36) NULL;

-- CreateIndex: compound index on truck_appointment
CREATE INDEX `truck_appointment_site_id_direction_status_slot_start_idx`
    ON `truck_appointment`(`site_id`, `direction`, `status`, `slot_start`);

-- AddForeignKey: truck_appointment.release_order_id -> release_order.id
ALTER TABLE `truck_appointment`
    ADD CONSTRAINT `truck_appointment_release_order_id_fkey`
    FOREIGN KEY (`release_order_id`) REFERENCES `release_order`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: trouble_case
CREATE TABLE `trouble_case` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `container_visit_id` CHAR(36) NOT NULL,
    `truck_visit_id` CHAR(36) NULL,
    `stage` ENUM('GATE_IN', 'GATE_PASS', 'GATE_OUT') NOT NULL,
    `checkpoint_code` VARCHAR(64) NOT NULL,
    `overridable` BOOLEAN NOT NULL,
    `detail_json` JSON NULL,
    `status` ENUM('OPEN', 'OVERRIDDEN', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    `opened_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `opened_by_id` CHAR(36) NOT NULL,
    `overridden_at` DATETIME(3) NULL,
    `overridden_by_id` CHAR(36) NULL,
    `override_reason` TEXT NULL,
    `resolved_at` DATETIME(3) NULL,
    `resolved_by_id` CHAR(36) NULL,

    INDEX `trouble_case_container_visit_id_status_idx`(`container_visit_id`, `status`),
    INDEX `trouble_case_site_id_status_opened_at_idx`(`site_id`, `status`, `opened_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey: trouble_case -> icd_site
ALTER TABLE `trouble_case`
    ADD CONSTRAINT `trouble_case_site_id_fkey`
    FOREIGN KEY (`site_id`) REFERENCES `icd_site`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: trouble_case -> container_visit
ALTER TABLE `trouble_case`
    ADD CONSTRAINT `trouble_case_container_visit_id_fkey`
    FOREIGN KEY (`container_visit_id`) REFERENCES `container_visit`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: trouble_case -> truck_visit (optional)
ALTER TABLE `trouble_case`
    ADD CONSTRAINT `trouble_case_truck_visit_id_fkey`
    FOREIGN KEY (`truck_visit_id`) REFERENCES `truck_visit`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey: trouble_case -> user (openedBy)
ALTER TABLE `trouble_case`
    ADD CONSTRAINT `trouble_case_opened_by_id_fkey`
    FOREIGN KEY (`opened_by_id`) REFERENCES `user`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: trouble_case -> user (overriddenBy, optional)
ALTER TABLE `trouble_case`
    ADD CONSTRAINT `trouble_case_overridden_by_id_fkey`
    FOREIGN KEY (`overridden_by_id`) REFERENCES `user`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey: trouble_case -> user (resolvedBy, optional)
ALTER TABLE `trouble_case`
    ADD CONSTRAINT `trouble_case_resolved_by_id_fkey`
    FOREIGN KEY (`resolved_by_id`) REFERENCES `user`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- ContPark workflow: quyền duyệt vượt Trouble Gate
INSERT IGNORE INTO `permission` (`id`, `code`, `name`, `description`, `active`, `created_at`, `updated_at`)
VALUES (UUID(), 'trouble_gate.override', 'Duyệt vượt Trouble Gate', 'Cho phép duyệt vượt các chốt kiểm soát có thể vượt tại Trouble Gate.', 1, NOW(3), NOW(3));

INSERT IGNORE INTO `role_permission` (`role_id`, `permission_id`, `created_at`)
SELECT r.`id`, p.`id`, NOW(3)
FROM `role` r
JOIN `permission` p ON p.`code` = 'trouble_gate.override'
WHERE r.`code` IN ('MANAGER', 'ADMIN');

-- ContPark workflow: setting mặc định cho mọi ICD hiện có
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_REQUIRE_APPOINTMENT_IN', 'true', 'STRING', NOW(3) FROM `icd_site` s;
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_REQUIRE_APPOINTMENT_OUT', 'true', 'STRING', NOW(3) FROM `icd_site` s;
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_REQUIRE_REPAIR', 'true', 'STRING', NOW(3) FROM `icd_site` s;
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_REQUIRE_RELEASE_ORDER', 'true', 'STRING', NOW(3) FROM `icd_site` s;
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_AUTO_WORK_INSTRUCTIONS', 'true', 'STRING', NOW(3) FROM `icd_site` s;
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'APPOINTMENT_GRACE_MINUTES', '60', 'STRING', NOW(3) FROM `icd_site` s;
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_ENFORCED_SINCE',
       CONCAT(LEFT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z'),
       'STRING', NOW(3)
FROM `icd_site` s;
