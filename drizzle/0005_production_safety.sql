ALTER TABLE `direct_auto_configs` MODIFY COLUMN `exchange` varchar(32) NOT NULL DEFAULT 'mexc';--> statement-breakpoint
ALTER TABLE `exchange_accounts` MODIFY COLUMN `exchange` varchar(32) NOT NULL DEFAULT 'mexc';--> statement-breakpoint
ALTER TABLE `direct_auto_configs` ADD `needsReconciliation` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `direct_order_logs` ADD `orderLinkId` varchar(32);--> statement-breakpoint
ALTER TABLE `users` ADD `sessionVersion` int DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `users` SET `sessionVersion` = 1;--> statement-breakpoint
ALTER TABLE `direct_order_logs` ADD CONSTRAINT `direct_order_logs_order_link_idx` UNIQUE(`orderLinkId`);
