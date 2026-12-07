CREATE TABLE `intervals_connection` (
	`id` integer PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	CONSTRAINT "intervals_connection_one_row" CHECK("intervals_connection"."id" = 1)
);
