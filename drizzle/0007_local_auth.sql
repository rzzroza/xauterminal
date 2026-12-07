CREATE TABLE `auth_login_attempts` (
	`bucketKey` varchar(64) NOT NULL,
	`attempts` int NOT NULL DEFAULT 0,
	`windowStartedAt` bigint NOT NULL,
	CONSTRAINT `auth_login_attempts_bucketKey` PRIMARY KEY(`bucketKey`)
);
--> statement-breakpoint
ALTER TABLE `users` ADD `username` varchar(32);--> statement-breakpoint
ALTER TABLE `users` ADD `passwordHash` varchar(255);--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_username_unique` UNIQUE(`username`);
