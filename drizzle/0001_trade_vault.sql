CREATE TABLE `backtest_runs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` varchar(64) NOT NULL,
	`strategy` varchar(48) NOT NULL,
	`strategyLabel` varchar(96) NOT NULL,
	`timeframe` varchar(8) NOT NULL,
	`bars` int NOT NULL,
	`params` text NOT NULL,
	`metrics` text NOT NULL,
	`trades` text NOT NULL,
	`equity` text NOT NULL,
	`netProfit` int NOT NULL DEFAULT 0,
	`winRate` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `backtest_runs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `terminal_states` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` varchar(64) NOT NULL,
	`state` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `terminal_states_id` PRIMARY KEY(`id`),
	CONSTRAINT `terminal_states_clientId_unique` UNIQUE(`clientId`)
);
--> statement-breakpoint
CREATE INDEX `backtest_runs_client_idx` ON `backtest_runs` (`clientId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `terminal_states_client_idx` ON `terminal_states` (`clientId`);