-- Up Migration
-- Admins deactivate users and medicines instead of deleting them, because
-- old orders still point at them. Inactive users can't log in; inactive
-- medicines disappear from the catalogue and can't be ordered.
ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE medicines ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE medicines ADD CONSTRAINT medicines_price_positive CHECK (price > 0);
ALTER TABLE pharmacies ADD CONSTRAINT pharmacies_eta_order CHECK (eta_min <= eta_max);
CREATE INDEX idx_users_role ON users(role);

-- Down Migration
DROP INDEX IF EXISTS idx_users_role;
ALTER TABLE pharmacies DROP CONSTRAINT IF EXISTS pharmacies_eta_order;
ALTER TABLE medicines DROP CONSTRAINT IF EXISTS medicines_price_positive;
ALTER TABLE medicines DROP COLUMN IF EXISTS is_active;
ALTER TABLE users DROP COLUMN IF EXISTS is_active;
