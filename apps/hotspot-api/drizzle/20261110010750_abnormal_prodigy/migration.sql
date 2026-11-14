CREATE TABLE `claims` (
	`tid` text NOT NULL,
	`tx` text NOT NULL,
	`exp` integer NOT NULL,
	`claimed_at` integer NOT NULL,
	CONSTRAINT `claims_pk` PRIMARY KEY(`tid`, `tx`)
);
