-- Up Migration
-- Where the order goes, and where its delivery partner is right now.
ALTER TABLE orders ADD COLUMN delivery_lat DECIMAL(10,7);
ALTER TABLE orders ADD COLUMN delivery_lng DECIMAL(10,7);
ALTER TABLE orders ADD COLUMN partner_lat DECIMAL(10,7);
ALTER TABLE orders ADD COLUMN partner_lng DECIMAL(10,7);
ALTER TABLE orders ADD COLUMN partner_location_at TIMESTAMPTZ;
ALTER TABLE orders ADD CONSTRAINT orders_delivery_point_complete
    CHECK ((delivery_lat IS NULL) = (delivery_lng IS NULL));

-- Down Migration
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_delivery_point_complete;
ALTER TABLE orders DROP COLUMN IF EXISTS partner_location_at;
ALTER TABLE orders DROP COLUMN IF EXISTS partner_lng;
ALTER TABLE orders DROP COLUMN IF EXISTS partner_lat;
ALTER TABLE orders DROP COLUMN IF EXISTS delivery_lng;
ALTER TABLE orders DROP COLUMN IF EXISTS delivery_lat;
