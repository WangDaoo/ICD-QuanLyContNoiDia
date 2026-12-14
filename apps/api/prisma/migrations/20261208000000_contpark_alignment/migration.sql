-- ContPark Alignment Migration
-- Step 0: Foundation — new tables, columns, enums, FK constraints
-- See: docs/superpowers/plans/2026-12-08-contpark-alignment.md

-- ─── Cleanse condition_code before converting to ENUM ────────────────────────
-- Per spec §4.4 note 1: map legacy free-text values written by the old mobile gate-in
-- form (GOOD / DAMAGED / DIRTY / SEAL_BROKEN). Unknown values are mapped conservatively to
-- MINOR_DAMAGE (forces re-inspection) instead of SOUND, so no damaged unit is silently
-- reported as sound. SEAL_BROKEN additionally sets seal_status = BROKEN after that column exists.
CREATE TEMPORARY TABLE `_legacy_seal_broken_reception` AS
  SELECT `id` FROM `container_reception` WHERE UPPER(TRIM(`condition_code`)) = 'SEAL_BROKEN';

UPDATE `container_reception`
SET `condition_code` = CASE UPPER(TRIM(`condition_code`))
    WHEN 'GOOD' THEN 'SOUND'
    WHEN 'OK' THEN 'SOUND'
    WHEN 'DIRTY' THEN 'MINOR_DAMAGE'
    WHEN 'SEAL_BROKEN' THEN 'MINOR_DAMAGE'
    WHEN 'DAMAGED' THEN 'MAJOR_DAMAGE'
    ELSE 'MINOR_DAMAGE'
  END
WHERE `condition_code` IS NOT NULL
  AND `condition_code` NOT IN ('SOUND', 'MINOR_DAMAGE', 'MAJOR_DAMAGE', 'NOT_SUITABLE_FOR_USE');

-- ─── Alter existing tables ───────────────────────────────────────────────────

-- user: add consignee_id, shipping_line_id, display_density
ALTER TABLE `user`
  ADD COLUMN `consignee_id` CHAR(36) NULL,
  ADD COLUMN `shipping_line_id` CHAR(36) NULL,
  ADD COLUMN `display_density` VARCHAR(30) NULL DEFAULT 'comfortable';

-- container_visit: add ContPark alignment fields and extend full_empty_status enum with BOTH
ALTER TABLE `container_visit`
  ADD COLUMN `session_type` ENUM('STANDARD', 'PRIORITY', 'STRIPPING', 'STUFFING') NULL,
  ADD COLUMN `priority_flag` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `shipping_line_id` CHAR(36) NULL,
  ADD COLUMN `depot_order_id` CHAR(36) NULL,
  ADD COLUMN `repair_status` ENUM('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NULL,
  ADD COLUMN `wash_status` ENUM('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NULL,
  ADD COLUMN `trouble_gate_at` DATETIME(3) NULL,
  MODIFY COLUMN `full_empty_status` ENUM('FULL', 'EMPTY', 'UNKNOWN', 'BOTH') NOT NULL DEFAULT 'UNKNOWN';

CREATE INDEX `container_visit_shipping_line_id_idx` ON `container_visit`(`shipping_line_id`);
CREATE INDEX `container_visit_depot_order_id_idx` ON `container_visit`(`depot_order_id`);

-- container_reception: convert condition_code to enum, add seal_status and eir_record_id
ALTER TABLE `container_reception`
  MODIFY COLUMN `condition_code` ENUM('SOUND', 'MINOR_DAMAGE', 'MAJOR_DAMAGE', 'NOT_SUITABLE_FOR_USE') NULL,
  ADD COLUMN `seal_status` ENUM('INTACT', 'BROKEN', 'MISSING', 'NOT_APPLICABLE') NULL DEFAULT 'NOT_APPLICABLE',
  ADD COLUMN `eir_record_id` CHAR(36) NULL;

CREATE INDEX `container_reception_eir_record_id_idx` ON `container_reception`(`eir_record_id`);

UPDATE `container_reception`
SET `seal_status` = 'BROKEN'
WHERE `id` IN (SELECT `id` FROM `_legacy_seal_broken_reception`);

DROP TEMPORARY TABLE `_legacy_seal_broken_reception`;

-- yard_block: add zone_id
ALTER TABLE `yard_block`
  ADD COLUMN `zone_id` CHAR(36) NULL;

CREATE INDEX `yard_block_zone_id_idx` ON `yard_block`(`zone_id`);

-- tariff_rule: add free_days, direction, consignee_id
ALTER TABLE `tariff_rule`
  ADD COLUMN `free_days` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `direction` ENUM('IMPORT', 'EXPORT', 'BOTH') NOT NULL DEFAULT 'BOTH',
  ADD COLUMN `consignee_id` CHAR(36) NULL;

-- invoice: add void fields
ALTER TABLE `invoice`
  ADD COLUMN `voided_at` DATETIME(3) NULL,
  ADD COLUMN `void_reason` TEXT NULL,
  ADD COLUMN `voided_by_id` CHAR(36) NULL;

-- edi_route: add sandbox and template fields
ALTER TABLE `edi_route`
  ADD COLUMN `sandbox_enabled` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `template_gate_in_id` CHAR(36) NULL,
  ADD COLUMN `template_gate_out_id` CHAR(36) NULL;

-- ─── Create new tables ───────────────────────────────────────────────────────

-- yard_zone (must be before yard_block FK)
CREATE TABLE `yard_zone` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `zone_type` ENUM('IMPORT', 'EXPORT', 'EMPTY', 'DANGEROUS_GOODS', 'REEFER', 'STRIPPING_STUFFING') NOT NULL,
    `color_hex` CHAR(7) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `yard_zone_site_id_code_key`(`site_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- depot_order (must be before container_visit FK)
CREATE TABLE `depot_order` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `shipping_line_id` CHAR(36) NOT NULL,
    `status` ENUM('DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `reference_number` VARCHAR(50) NULL,
    `order_type` ENUM('MOVE', 'INSPECT', 'STRIP_STUFF', 'REPAIR', 'WASH', 'SURVEY') NOT NULL,
    `quantity` INTEGER NOT NULL DEFAULT 0,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `due_date` DATETIME(3) NULL,

    INDEX `depot_order_site_id_status_idx`(`site_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- eir_record
CREATE TABLE `eir_record` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `container_visit_id` CHAR(36) NOT NULL,
    `eir_type` ENUM('GATE_IN', 'GATE_OUT', 'SURVEY') NOT NULL,
    `condition_code` ENUM('SOUND', 'MINOR_DAMAGE', 'MAJOR_DAMAGE', 'NOT_SUITABLE_FOR_USE') NOT NULL DEFAULT 'SOUND',
    `seal_status` ENUM('INTACT', 'BROKEN', 'MISSING', 'NOT_APPLICABLE') NOT NULL DEFAULT 'NOT_APPLICABLE',
    `seal_number` VARCHAR(50) NULL,
    `overall_notes` TEXT NULL,
    `pdf_url` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by_id` CHAR(36) NULL,

    INDEX `eir_record_site_id_container_visit_id_idx`(`site_id`, `container_visit_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- container_damage
CREATE TABLE `container_damage` (
    `id` CHAR(36) NOT NULL,
    `container_visit_id` CHAR(36) NOT NULL,
    `eir_record_id` CHAR(36) NULL,
    `face` ENUM('ROOF', 'FLOOR', 'LEFT_SIDE', 'RIGHT_SIDE', 'FRONT_DOOR', 'REAR') NOT NULL,
    `damage_type` ENUM('DENT', 'HOLE', 'CUT', 'BEND', 'CORROSION', 'OTHER') NULL,
    `repair_method` ENUM('WELD', 'PATCH', 'SEAL', 'REPLACE') NULL,
    `cedex_component` CHAR(2) NULL,
    `cedex_damage_code` CHAR(2) NULL,
    `cedex_repair_code` CHAR(2) NULL,
    `position` VARCHAR(50) NULL,
    `severity` INTEGER NULL,
    `photo_url` VARCHAR(500) NULL,
    `notes` TEXT NULL,
    `recorded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `recorded_by_id` CHAR(36) NULL,

    INDEX `container_damage_container_visit_id_idx`(`container_visit_id`),
    INDEX `container_damage_eir_record_id_idx`(`eir_record_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- truck_appointment
CREATE TABLE `truck_appointment` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `slot_start` DATETIME(3) NOT NULL,
    `slot_end` DATETIME(3) NOT NULL,
    `transporter_id` CHAR(36) NULL,
    `plate_number` VARCHAR(20) NULL,
    `container_number` VARCHAR(15) NULL,
    `truck_visit_id` CHAR(36) NULL,
    `notes` TEXT NULL,
    `status` ENUM('BOOKED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'BOOKED',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by_id` CHAR(36) NOT NULL,

    UNIQUE INDEX `truck_appointment_truck_visit_id_key`(`truck_visit_id`),
    INDEX `truck_appointment_site_id_slot_start_status_idx`(`site_id`, `slot_start`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- work_instruction
CREATE TABLE `work_instruction` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `container_visit_id` CHAR(36) NOT NULL,
    `wi_type` ENUM('MOVE', 'INSPECT', 'STRIP_STUFF', 'REPAIR', 'WASH', 'SURVEY') NOT NULL,
    `status` ENUM('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `priority` INTEGER NOT NULL DEFAULT 0,
    `assigned_to_id` CHAR(36) NULL,
    `target_slot_id` CHAR(36) NULL,
    `notes` TEXT NULL,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by_id` CHAR(36) NOT NULL,

    INDEX `work_instruction_site_id_status_idx`(`site_id`, `status`),
    INDEX `work_instruction_container_visit_id_idx`(`container_visit_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- repair_estimate
CREATE TABLE `repair_estimate` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `container_visit_id` CHAR(36) NOT NULL,
    `status` ENUM('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'DRAFT',
    `repair_standard` ENUM('IICL', 'CARRIER', 'DEPOT') NOT NULL DEFAULT 'IICL',
    `total_cost` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `currency` CHAR(3) NOT NULL DEFAULT 'VND',
    `submitted_at` DATETIME(3) NULL,
    `approved_at` DATETIME(3) NULL,
    `approved_by_id` CHAR(36) NULL,
    `rejection_reason` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by_id` CHAR(36) NOT NULL,

    INDEX `repair_estimate_site_id_status_idx`(`site_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- repair_estimate_item
CREATE TABLE `repair_estimate_item` (
    `id` CHAR(36) NOT NULL,
    `estimate_id` CHAR(36) NOT NULL,
    `container_damage_id` CHAR(36) NULL,
    `face` ENUM('ROOF', 'FLOOR', 'LEFT_SIDE', 'RIGHT_SIDE', 'FRONT_DOOR', 'REAR') NOT NULL,
    `damage_type` ENUM('DENT', 'HOLE', 'CUT', 'BEND', 'CORROSION', 'OTHER') NULL,
    `repair_method` ENUM('WELD', 'PATCH', 'SEAL', 'REPLACE') NULL,
    `cedex_component` CHAR(2) NULL,
    `cedex_damage_code` CHAR(2) NULL,
    `cedex_repair_code` CHAR(2) NULL,
    `quantity` INTEGER NOT NULL DEFAULT 1,
    `unit_cost` DECIMAL(15, 2) NOT NULL,
    `total_cost` DECIMAL(15, 2) NOT NULL,
    `notes` TEXT NULL,

    INDEX `repair_estimate_item_estimate_id_idx`(`estimate_id`),
    INDEX `repair_estimate_item_container_damage_id_idx`(`container_damage_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- repair_work_order
CREATE TABLE `repair_work_order` (
    `id` CHAR(36) NOT NULL,
    `estimate_id` CHAR(36) NOT NULL,
    `status` ENUM('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `assigned_to_id` CHAR(36) NULL,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `technician_notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `repair_work_order_estimate_id_key`(`estimate_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- edi_template (must be before edi_route FK)
CREATE TABLE `edi_template` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `event_type` ENUM('GATE_IN', 'GATE_OUT', 'SHIFT') NOT NULL,
    `description` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `edi_template_site_id_name_key`(`site_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- edi_template_version
CREATE TABLE `edi_template_version` (
    `id` CHAR(36) NOT NULL,
    `template_id` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `content` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by_id` CHAR(36) NOT NULL,

    UNIQUE INDEX `edi_template_version_template_id_version_key`(`template_id`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- release_order
CREATE TABLE `release_order` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `consignee_id` CHAR(36) NOT NULL,
    `status` ENUM('PENDING', 'AUTHORIZED', 'FULFILLED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `reference_number` VARCHAR(50) NULL,
    `valid_until` DATETIME(3) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `authorized_at` DATETIME(3) NULL,
    `authorized_by_id` CHAR(36) NULL,
    `created_by_portal` BOOLEAN NOT NULL DEFAULT false,

    INDEX `release_order_site_id_status_idx`(`site_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- release_order_item
CREATE TABLE `release_order_item` (
    `id` CHAR(36) NOT NULL,
    `release_order_id` CHAR(36) NOT NULL,
    `container_number` VARCHAR(15) NULL,
    `container_visit_id` CHAR(36) NULL,
    `status` ENUM('PENDING', 'MATCHED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',

    INDEX `release_order_item_release_order_id_idx`(`release_order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- user_saved_filter
CREATE TABLE `user_saved_filter` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `view` VARCHAR(50) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `filter_json` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `user_saved_filter_user_id_view_idx`(`user_id`, `view`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ─── Add FK constraints for new columns on existing tables ───────────────────

ALTER TABLE `user` ADD CONSTRAINT `user_consignee_id_fkey` FOREIGN KEY (`consignee_id`) REFERENCES `consignee`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `user` ADD CONSTRAINT `user_shipping_line_id_fkey` FOREIGN KEY (`shipping_line_id`) REFERENCES `shipping_line`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `container_visit` ADD CONSTRAINT `container_visit_shipping_line_id_fkey` FOREIGN KEY (`shipping_line_id`) REFERENCES `shipping_line`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `container_visit` ADD CONSTRAINT `container_visit_depot_order_id_fkey` FOREIGN KEY (`depot_order_id`) REFERENCES `depot_order`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `container_reception` ADD CONSTRAINT `container_reception_eir_record_id_fkey` FOREIGN KEY (`eir_record_id`) REFERENCES `eir_record`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `yard_block` ADD CONSTRAINT `yard_block_zone_id_fkey` FOREIGN KEY (`zone_id`) REFERENCES `yard_zone`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `edi_route` ADD CONSTRAINT `edi_route_template_gate_in_id_fkey` FOREIGN KEY (`template_gate_in_id`) REFERENCES `edi_template`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `edi_route` ADD CONSTRAINT `edi_route_template_gate_out_id_fkey` FOREIGN KEY (`template_gate_out_id`) REFERENCES `edi_template`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- ─── Add FK constraints for new tables ──────────────────────────────────────

ALTER TABLE `yard_zone` ADD CONSTRAINT `yard_zone_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `icd_site`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `depot_order` ADD CONSTRAINT `depot_order_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `icd_site`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `depot_order` ADD CONSTRAINT `depot_order_shipping_line_id_fkey` FOREIGN KEY (`shipping_line_id`) REFERENCES `shipping_line`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `eir_record` ADD CONSTRAINT `eir_record_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `icd_site`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `eir_record` ADD CONSTRAINT `eir_record_container_visit_id_fkey` FOREIGN KEY (`container_visit_id`) REFERENCES `container_visit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `eir_record` ADD CONSTRAINT `eir_record_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `container_damage` ADD CONSTRAINT `container_damage_container_visit_id_fkey` FOREIGN KEY (`container_visit_id`) REFERENCES `container_visit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `container_damage` ADD CONSTRAINT `container_damage_eir_record_id_fkey` FOREIGN KEY (`eir_record_id`) REFERENCES `eir_record`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `container_damage` ADD CONSTRAINT `container_damage_recorded_by_id_fkey` FOREIGN KEY (`recorded_by_id`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `truck_appointment` ADD CONSTRAINT `truck_appointment_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `icd_site`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `truck_appointment` ADD CONSTRAINT `truck_appointment_transporter_id_fkey` FOREIGN KEY (`transporter_id`) REFERENCES `transporter`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `truck_appointment` ADD CONSTRAINT `truck_appointment_truck_visit_id_fkey` FOREIGN KEY (`truck_visit_id`) REFERENCES `truck_visit`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `truck_appointment` ADD CONSTRAINT `truck_appointment_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `work_instruction` ADD CONSTRAINT `work_instruction_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `icd_site`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `work_instruction` ADD CONSTRAINT `work_instruction_container_visit_id_fkey` FOREIGN KEY (`container_visit_id`) REFERENCES `container_visit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `work_instruction` ADD CONSTRAINT `work_instruction_assigned_to_id_fkey` FOREIGN KEY (`assigned_to_id`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `work_instruction` ADD CONSTRAINT `work_instruction_target_slot_id_fkey` FOREIGN KEY (`target_slot_id`) REFERENCES `yard_slot`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `work_instruction` ADD CONSTRAINT `work_instruction_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `repair_estimate` ADD CONSTRAINT `repair_estimate_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `icd_site`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `repair_estimate` ADD CONSTRAINT `repair_estimate_container_visit_id_fkey` FOREIGN KEY (`container_visit_id`) REFERENCES `container_visit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `repair_estimate` ADD CONSTRAINT `repair_estimate_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `repair_estimate` ADD CONSTRAINT `repair_estimate_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `repair_estimate_item` ADD CONSTRAINT `repair_estimate_item_estimate_id_fkey` FOREIGN KEY (`estimate_id`) REFERENCES `repair_estimate`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `repair_estimate_item` ADD CONSTRAINT `repair_estimate_item_container_damage_id_fkey` FOREIGN KEY (`container_damage_id`) REFERENCES `container_damage`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `repair_work_order` ADD CONSTRAINT `repair_work_order_estimate_id_fkey` FOREIGN KEY (`estimate_id`) REFERENCES `repair_estimate`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `repair_work_order` ADD CONSTRAINT `repair_work_order_assigned_to_id_fkey` FOREIGN KEY (`assigned_to_id`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `edi_template` ADD CONSTRAINT `edi_template_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `icd_site`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `edi_template_version` ADD CONSTRAINT `edi_template_version_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `edi_template`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `edi_template_version` ADD CONSTRAINT `edi_template_version_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `release_order` ADD CONSTRAINT `release_order_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `icd_site`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `release_order` ADD CONSTRAINT `release_order_consignee_id_fkey` FOREIGN KEY (`consignee_id`) REFERENCES `consignee`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `release_order` ADD CONSTRAINT `release_order_authorized_by_id_fkey` FOREIGN KEY (`authorized_by_id`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `release_order_item` ADD CONSTRAINT `release_order_item_release_order_id_fkey` FOREIGN KEY (`release_order_id`) REFERENCES `release_order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `release_order_item` ADD CONSTRAINT `release_order_item_container_visit_id_fkey` FOREIGN KEY (`container_visit_id`) REFERENCES `container_visit`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `user_saved_filter` ADD CONSTRAINT `user_saved_filter_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Invoice re-issue: drop unique constraint, create regular index
CREATE INDEX `invoice_service_order_id_idx` ON `invoice`(`service_order_id`);
DROP INDEX `invoice_service_order_id_key` ON `invoice`;

-- Invoice void audit: add FK constraint for voided_by_id → user (defect 20)
ALTER TABLE `invoice` ADD CONSTRAINT `invoice_voided_by_id_fkey` FOREIGN KEY (`voided_by_id`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- TariffRule consignee index for billing lookups by consignee (defect 21)
CREATE INDEX `tariff_rule_consignee_id_idx` ON `tariff_rule`(`consignee_id`);
