CREATE TABLE `told_notices` (
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`notification_id` text,
	CONSTRAINT `told_notices_pk` PRIMARY KEY(`kind`, `id`)
);
