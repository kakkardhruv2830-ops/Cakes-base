-- the logo / text printing charge inside each order line (0 for plain lines and older orders)
ALTER TABLE "OrderItem" ADD COLUMN "logoPaise" INTEGER NOT NULL DEFAULT 0;
