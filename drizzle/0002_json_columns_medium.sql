ALTER TABLE `backtest_runs` MODIFY COLUMN `params` mediumtext NOT NULL;--> statement-breakpoint
ALTER TABLE `backtest_runs` MODIFY COLUMN `metrics` mediumtext NOT NULL;--> statement-breakpoint
ALTER TABLE `backtest_runs` MODIFY COLUMN `trades` mediumtext NOT NULL;--> statement-breakpoint
ALTER TABLE `backtest_runs` MODIFY COLUMN `equity` mediumtext NOT NULL;--> statement-breakpoint
ALTER TABLE `terminal_states` MODIFY COLUMN `state` mediumtext NOT NULL;