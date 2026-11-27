-- Up Migration
-- The full MediFast schema as of phase 1.

CREATE TABLE users (
    user_id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(160) UNIQUE NOT NULL,
    phone VARCHAR(30),
    password_hash TEXT NOT NULL,
    hostel VARCHAR(120),
    role VARCHAR(20) NOT NULL DEFAULT 'STUDENT'
        CHECK (role IN ('STUDENT', 'PHARMACY', 'DELIVERY', 'ADMIN')),
    pharmacy_id INT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE pharmacies (
    pharmacy_id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    location VARCHAR(255) NOT NULL,
    latitude DECIMAL(10,7),
    longitude DECIMAL(10,7),
    eta_min INT DEFAULT 10,
    eta_max INT DEFAULT 15,
    delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 10 CHECK (delivery_fee >= 0),
    is_open BOOLEAN DEFAULT TRUE,
    is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE categories (
    category_id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE medicines (
    medicine_id SERIAL PRIMARY KEY,
    name VARCHAR(180) NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    category_id INT REFERENCES categories(category_id),
    description TEXT,
    image_url TEXT,
    requires_prescription BOOLEAN DEFAULT FALSE
);

CREATE TABLE inventory (
    inventory_id SERIAL PRIMARY KEY,
    pharmacy_id INT NOT NULL
        REFERENCES pharmacies(pharmacy_id) ON DELETE CASCADE,
    medicine_id INT NOT NULL
        REFERENCES medicines(medicine_id) ON DELETE CASCADE,
    quantity INT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    price_override DECIMAL(10,2),
    UNIQUE (pharmacy_id, medicine_id)
);

CREATE TABLE orders (
    order_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id),
    pharmacy_id INT NOT NULL REFERENCES pharmacies(pharmacy_id),
    status VARCHAR(30) NOT NULL DEFAULT 'PLACED'
        CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'ASSIGNED',
                          'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
    subtotal DECIMAL(10,2) NOT NULL,
    delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 0,
    -- amount = subtotal + delivery_fee, the total the student pays.
    amount DECIMAL(10,2) NOT NULL,
    address TEXT,
    prescription_id INT,
    delivery_partner_id INT REFERENCES users(user_id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE order_items (
    order_item_id SERIAL PRIMARY KEY,
    order_id INT NOT NULL
        REFERENCES orders(order_id) ON DELETE CASCADE,
    medicine_id INT NOT NULL REFERENCES medicines(medicine_id),
    quantity INT NOT NULL CHECK (quantity > 0),
    unit_price DECIMAL(10,2) NOT NULL
);

-- Audit trail: one row per status change, used for the order timeline.
CREATE TABLE order_status_log (
    log_id SERIAL PRIMARY KEY,
    order_id INT NOT NULL
        REFERENCES orders(order_id) ON DELETE CASCADE,
    from_status VARCHAR(30),
    to_status VARCHAR(30) NOT NULL,
    changed_by INT REFERENCES users(user_id),
    note TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE prescriptions (
    prescription_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL
        REFERENCES users(user_id) ON DELETE CASCADE,
    -- The pharmacy the student sent this prescription to. Only that pharmacy can see it.
    pharmacy_id INT NOT NULL
        REFERENCES pharmacies(pharmacy_id),
    image_url TEXT NOT NULL,
    original_name VARCHAR(255),
    mime_type VARCHAR(60),
    note TEXT,
    reject_reason TEXT,
    verification_status VARCHAR(20) DEFAULT 'PENDING'
        CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
    uploaded_at TIMESTAMPTZ DEFAULT NOW(),
    verified_at TIMESTAMPTZ,
    -- Set when verified. After this a new prescription is needed.
    valid_until TIMESTAMPTZ,
    verified_by INT REFERENCES users(user_id)
);

ALTER TABLE users
ADD CONSTRAINT users_pharmacy_fk
FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(pharmacy_id);

ALTER TABLE orders
ADD CONSTRAINT orders_prescription_fk
FOREIGN KEY (prescription_id) REFERENCES prescriptions(prescription_id);

-- Indexes for the most common lookups.
CREATE INDEX idx_orders_user ON orders(user_id, created_at DESC);
CREATE INDEX idx_orders_pharmacy_status ON orders(pharmacy_id, status);
CREATE INDEX idx_orders_delivery_partner ON orders(delivery_partner_id) WHERE delivery_partner_id IS NOT NULL;
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_inventory_medicine ON inventory(medicine_id);
CREATE INDEX idx_prescriptions_user ON prescriptions(user_id, uploaded_at DESC);
CREATE INDEX idx_prescriptions_pharmacy ON prescriptions(pharmacy_id, verification_status);
CREATE INDEX idx_status_log_order ON order_status_log(order_id, created_at);

-- Down Migration
DROP TABLE IF EXISTS order_status_log, order_items, orders, prescriptions, inventory, medicines, categories, users, pharmacies CASCADE;
