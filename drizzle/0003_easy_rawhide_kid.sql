CREATE TABLE `direct_auto_configs` (
	`id` varchar(80) NOT NULL,
	`userId` varchar(64) NOT NULL,
	`exchange` varchar(32) NOT NULL DEFAULT 'bybit',
	`environment` enum('demo','live') NOT NULL,
	`symbol` varchar(32) NOT NULL,
	`timeframe` varchar(8) NOT NULL,
	`strategy` varchar(32) NOT NULL,
	`params` text NOT NULL,
	`bars` int NOT NULL,
	`balance` double NOT NULL,
	`spread` double NOT NULL DEFAULT 0,
	`commissionPerLot` double NOT NULL DEFAULT 0,
	`maxSpread` double NOT NULL,
	`maxPositions` int NOT NULL,
	`dailyLossPct` double NOT NULL,
	`riskPct` double NOT NULL,
	`state` enum('running','stopped') NOT NULL DEFAULT 'stopped',
	`dayKey` varchar(10),
	`dayStartEquity` double,
	`lastProcessedBar` bigint,
	`orderCount` int NOT NULL DEFAULT 0,
	`lastOrderAt` bigint,
	`lastTickAt` bigint,
	`lastReason` varchar(255),
	`lastError` varchar(500),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `direct_auto_configs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `direct_order_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` varchar(64) NOT NULL,
	`configId` varchar(80),
	`environment` enum('demo','live') NOT NULL,
	`symbol` varchar(32) NOT NULL,
	`side` varchar(8) NOT NULL,
	`qty` double NOT NULL,
	`stopLoss` double,
	`takeProfit` double,
	`exchangeOrderId` varchar(64),
	`status` varchar(32) NOT NULL,
	`message` varchar(500),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `direct_order_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exchange_accounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` varchar(64) NOT NULL,
	`exchange` varchar(32) NOT NULL DEFAULT 'bybit',
	`environment` enum('demo','live') NOT NULL,
	`label` varchar(96) NOT NULL,
	`apiKeySealed` text NOT NULL,
	`apiSecretSealed` text NOT NULL,
	`keyFingerprint` varchar(32) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `exchange_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `exchange_accounts_user_env_idx` UNIQUE(`userId`,`exchange`,`environment`)
);
--> statement-breakpoint
CREATE INDEX `direct_auto_configs_user_idx` ON `direct_auto_configs` (`userId`);--> statement-breakpoint
CREATE INDEX `direct_auto_configs_state_idx` ON `direct_auto_configs` (`state`);--> statement-breakpoint
CREATE INDEX `direct_order_logs_user_idx` ON `direct_order_logs` (`userId`,`createdAt`);