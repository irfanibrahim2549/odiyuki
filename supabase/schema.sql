-- ============================================================================
-- Odiyuki — Web Katalog Aksesoris & Order Notes Generator
-- Supabase Schema, Auto-SKU Trigger, Storage Bucket & RLS Policies
-- ============================================================================

-- 1. Tabel Kategori (Admin bisa tambah kategori sendiri)
CREATE TABLE IF NOT EXISTS categories (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,        -- Contoh: 'Keychain', 'Phone Holder'
  prefix TEXT UNIQUE NOT NULL,      -- Contoh: 'KC', 'PH' (2-4 huruf kapital untuk SKU)
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Tabel Produk
CREATE TABLE IF NOT EXISTS products (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  sku TEXT UNIQUE NOT NULL,         -- Ter-generate otomatis (misal: 'KC-001')
  name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  category_id UUID REFERENCES categories(id) ON DELETE RESTRICT NOT NULL,
  images TEXT[] NOT NULL DEFAULT '{}', -- Array URL foto untuk carousel detail produk
  is_available BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Function & Trigger Auto-Generate SKU saat Insert Produk Baru
CREATE OR REPLACE FUNCTION generate_product_sku()
RETURNS TRIGGER AS $$
DECLARE
  cat_prefix TEXT;
  next_num INTEGER;
BEGIN
  -- Ambil prefix dari kategori yang dipilih
  SELECT prefix INTO cat_prefix FROM categories WHERE id = NEW.category_id;

  IF cat_prefix IS NULL THEN
    RAISE EXCEPTION 'Kategori tidak ditemukan untuk category_id: %', NEW.category_id;
  END IF;

  -- Hitung urutan berikutnya berdasarkan prefix tersebut
  SELECT COALESCE(MAX(CAST(SPLIT_PART(sku, '-', 2) AS INTEGER)), 0) + 1
  INTO next_num
  FROM products
  WHERE sku LIKE cat_prefix || '-%';

  -- Format menjadi PREFIX-001 (3 digit padding)
  NEW.sku := cat_prefix || '-' || LPAD(next_num::TEXT, 3, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auto_sku ON products;
CREATE TRIGGER trg_auto_sku
BEFORE INSERT ON products
FOR EACH ROW
WHEN (NEW.sku IS NULL OR NEW.sku = '')
EXECUTE FUNCTION generate_product_sku();

-- 4. Permissions (GRANT) & Row Level Security (RLS) untuk tabel categories & products
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON TABLE categories, products TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE categories, products TO authenticated;

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;

-- Public (anon & authenticated) boleh membaca kategori & produk
DROP POLICY IF EXISTS "Public can view categories" ON categories;
CREATE POLICY "Public can view categories"
ON categories FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "Public can view products" ON products;
CREATE POLICY "Public can view products"
ON products FOR SELECT
TO anon, authenticated
USING (true);

-- Hanya Admin (authenticated) yang boleh INSERT, UPDATE, DELETE
DROP POLICY IF EXISTS "Authenticated can insert categories" ON categories;
CREATE POLICY "Authenticated can insert categories"
ON categories FOR INSERT
TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can update categories" ON categories;
CREATE POLICY "Authenticated can update categories"
ON categories FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can delete categories" ON categories;
CREATE POLICY "Authenticated can delete categories"
ON categories FOR DELETE
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Authenticated can insert products" ON products;
CREATE POLICY "Authenticated can insert products"
ON products FOR INSERT
TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can update products" ON products;
CREATE POLICY "Authenticated can update products"
ON products FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can delete products" ON products;
CREATE POLICY "Authenticated can delete products"
ON products FOR DELETE
TO authenticated
USING (true);

-- 5. Storage Bucket 'product-images' (Public untuk CORS html-to-image)
INSERT INTO storage.buckets (id, name, public)
VALUES ('product-images', 'product-images', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public can view product images" ON storage.objects;
CREATE POLICY "Public can view product images"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Authenticated can upload product images" ON storage.objects;
CREATE POLICY "Authenticated can upload product images"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Authenticated can delete product images" ON storage.objects;
CREATE POLICY "Authenticated can delete product images"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'product-images');

-- 6. Seed Kategori Awal (Opsional)
INSERT INTO categories (name, prefix) VALUES
  ('Keychain', 'KC'),
  ('Phone Holder', 'PH'),
  ('Strap HP', 'ST'),
  ('Pin & Brooch', 'PB')
ON CONFLICT (name) DO NOTHING;

-- 7. Tabel Pengaturan Toko (Nomor WhatsApp Owner Dinamis)
CREATE TABLE IF NOT EXISTS store_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  owner_wa_phone TEXT NOT NULL,
  owner_wa_display TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);

GRANT SELECT ON TABLE store_settings TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE store_settings TO authenticated;

ALTER TABLE store_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view store settings" ON store_settings;
CREATE POLICY "Public can view store settings"
ON store_settings FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "Authenticated can insert store settings" ON store_settings;
CREATE POLICY "Authenticated can insert store settings"
ON store_settings FOR INSERT
TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can update store settings" ON store_settings;
CREATE POLICY "Authenticated can update store settings"
ON store_settings FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

INSERT INTO store_settings (id, owner_wa_phone, owner_wa_display)
VALUES ('default', '6285850757148', '0858-5075-7148')
ON CONFLICT (id) DO UPDATE SET
  owner_wa_phone = EXCLUDED.owner_wa_phone,
  owner_wa_display = EXCLUDED.owner_wa_display;

-- 8. Tabel Pesanan (Orders) & Status Realtime Publik (Tanpa PII)
CREATE TABLE IF NOT EXISTS orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  order_code TEXT UNIQUE NOT NULL,
  buyer_name TEXT NOT NULL,
  buyer_phone TEXT NOT NULL,
  buyer_address TEXT DEFAULT '',
  buyer_notes TEXT DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_qty INTEGER NOT NULL CHECK (total_qty > 0),
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  cancel_reason TEXT,
  confirmed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);

CREATE TABLE IF NOT EXISTS order_statuses (
  order_code TEXT PRIMARY KEY REFERENCES orders(order_code) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  cancel_reason TEXT,
  confirmed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE order_statuses REPLICA IDENTITY FULL;

CREATE OR REPLACE FUNCTION sync_order_status()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO order_statuses (
    order_code,
    status,
    cancel_reason,
    confirmed_at,
    cancelled_at,
    updated_at
  )
  VALUES (
    NEW.order_code,
    NEW.status,
    NEW.cancel_reason,
    NEW.confirmed_at,
    NEW.cancelled_at,
    COALESCE(NEW.updated_at, now())
  )
  ON CONFLICT (order_code) DO UPDATE SET
    status = EXCLUDED.status,
    cancel_reason = EXCLUDED.cancel_reason,
    confirmed_at = EXCLUDED.confirmed_at,
    cancelled_at = EXCLUDED.cancelled_at,
    updated_at = EXCLUDED.updated_at;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_sync_order_status ON orders;
CREATE TRIGGER trg_sync_order_status
AFTER INSERT OR UPDATE OF status, cancel_reason, confirmed_at, cancelled_at, updated_at ON orders
FOR EACH ROW
EXECUTE FUNCTION sync_order_status();

-- RLS orders: anon hanya boleh INSERT (data pembeli aman dari scraping)
GRANT INSERT ON TABLE orders TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE orders TO authenticated;

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can create orders" ON orders;
CREATE POLICY "Public can create orders"
ON orders FOR INSERT
TO anon, authenticated
WITH CHECK (status = 'pending');

DROP POLICY IF EXISTS "Authenticated can view orders" ON orders;
CREATE POLICY "Authenticated can view orders"
ON orders FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Authenticated can update orders" ON orders;
CREATE POLICY "Authenticated can update orders"
ON orders FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can delete orders" ON orders;
CREATE POLICY "Authenticated can delete orders"
ON orders FOR DELETE
TO authenticated
USING (true);

-- RLS order_statuses: publik non-PII untuk sinkronisasi Realtime halaman pembeli
GRANT SELECT ON TABLE order_statuses TO anon, authenticated;

ALTER TABLE order_statuses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view order statuses" ON order_statuses;
CREATE POLICY "Public can view order statuses"
ON order_statuses FOR SELECT
TO anon, authenticated
USING (true);

-- Aktifkan Supabase Realtime secara idempoten
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'order_statuses'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.order_statuses;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;
END $$;
