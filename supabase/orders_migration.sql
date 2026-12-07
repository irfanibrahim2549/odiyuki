-- ============================================================================
-- Odiyuki — Migrasi Fitur Orders, Status Konfirmasi/Batal & Supabase Realtime
-- Jalankan 1x di Supabase Dashboard > SQL Editor
-- ============================================================================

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

GRANT SELECT ON TABLE order_statuses TO anon, authenticated;

ALTER TABLE order_statuses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view order statuses" ON order_statuses;
CREATE POLICY "Public can view order statuses"
ON order_statuses FOR SELECT
TO anon, authenticated
USING (true);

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
