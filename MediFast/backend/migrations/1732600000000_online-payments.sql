-- Up Migration
-- Online payments through Razorpay. Cash-on-delivery orders keep payment_status 'NOT_REQUIRED'.
ALTER TABLE orders ADD COLUMN payment_method VARCHAR(10) NOT NULL DEFAULT 'COD'
    CHECK (payment_method IN ('COD', 'ONLINE'));
ALTER TABLE orders ADD COLUMN payment_status VARCHAR(20) NOT NULL DEFAULT 'NOT_REQUIRED'
    CHECK (payment_status IN ('NOT_REQUIRED', 'PENDING', 'PAID', 'FAILED', 'REFUNDED', 'REFUND_FAILED'));
ALTER TABLE orders ADD COLUMN razorpay_order_id VARCHAR(40) UNIQUE;
ALTER TABLE orders ADD COLUMN razorpay_payment_id VARCHAR(40);
ALTER TABLE orders ADD COLUMN razorpay_refund_id VARCHAR(40);
ALTER TABLE orders ADD COLUMN paid_at TIMESTAMPTZ;
-- Finds unpaid online orders to expire.
CREATE INDEX idx_orders_unpaid ON orders(created_at)
    WHERE payment_method = 'ONLINE' AND payment_status IN ('PENDING', 'FAILED') AND status = 'PLACED';

-- Down Migration
DROP INDEX IF EXISTS idx_orders_unpaid;
ALTER TABLE orders DROP COLUMN IF EXISTS paid_at;
ALTER TABLE orders DROP COLUMN IF EXISTS razorpay_refund_id;
ALTER TABLE orders DROP COLUMN IF EXISTS razorpay_payment_id;
ALTER TABLE orders DROP COLUMN IF EXISTS razorpay_order_id;
ALTER TABLE orders DROP COLUMN IF EXISTS payment_status;
ALTER TABLE orders DROP COLUMN IF EXISTS payment_method;
