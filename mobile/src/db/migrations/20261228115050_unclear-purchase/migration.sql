CREATE TABLE `unclear_purchase` (
	`id` integer PRIMARY KEY,
	`draft_id` text,
	CONSTRAINT "unclear_purchase_one_row" CHECK("id" = 1)
);
