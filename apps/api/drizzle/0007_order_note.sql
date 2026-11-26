-- Customer note on orders: captured on the payment screen and when a tab
-- is held (draft). Plain ADD COLUMN — no rebuild needed.
ALTER TABLE `orders` ADD `note` text;
