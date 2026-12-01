CREATE TABLE `qr_codes` (
	`id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`restaurant_id` varchar(36) NOT NULL,
	`label` varchar(120),
	`is_active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `qr_codes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `qr_codes` ADD CONSTRAINT `qr_codes_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `qr_codes` ADD CONSTRAINT `qr_codes_restaurant_fk` FOREIGN KEY (`restaurant_id`,`organization_id`) REFERENCES `restaurants`(`id`,`organization_id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `qr_codes_organization_id_idx` ON `qr_codes` (`organization_id`);--> statement-breakpoint
CREATE INDEX `qr_codes_restaurant_idx` ON `qr_codes` (`restaurant_id`,`organization_id`);