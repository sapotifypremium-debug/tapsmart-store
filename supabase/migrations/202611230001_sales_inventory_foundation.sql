-- TapSmart Store: Sales and Inventory foundation
-- Existing orders and settings tables are preserved.

BEGIN;

CREATE TABLE IF NOT EXISTS public.business_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  production_cost_per_card numeric(10,2) NOT NULL DEFAULT 234
    CHECK (production_cost_per_card >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.business_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.sales_managers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.manager_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  manager_id uuid NOT NULL REFERENCES public.sales_managers(id),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  manager_id uuid REFERENCES public.sales_managers(id),
  full_name text NOT NULL,
  phone text NOT NULL,
  address text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inventory_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code text NOT NULL UNIQUE,
  quantity_produced integer NOT NULL CHECK (quantity_produced > 0),
  remaining_quantity integer NOT NULL CHECK (
    remaining_quantity >= 0
    AND remaining_quantity <= quantity_produced
  ),
  unit_cost numeric(10,2) NOT NULL CHECK (unit_cost >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_no bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  customer_id uuid REFERENCES public.customers(id),
  manager_id uuid REFERENCES public.sales_managers(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(10,2) NOT NULL CHECK (unit_price >= 0),
  subtotal numeric(12,2) NOT NULL CHECK (subtotal >= 0),
  cost_of_goods numeric(12,2) NOT NULL CHECK (cost_of_goods >= 0),
  status text NOT NULL DEFAULT 'Recorded'
    CHECK (status IN ('Recorded', 'Cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL REFERENCES public.sales(id),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  payment_method text,
  reference text,
  status text NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Verified', 'Rejected')),
  entered_by_manager_id uuid REFERENCES public.sales_managers(id),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid REFERENCES public.inventory_batches(id),
  movement_type text NOT NULL CHECK (
    movement_type IN (
      'opening_stock', 'production', 'online_sale',
      'manual_sale', 'cancellation_restore',
      'damaged', 'adjustment'
    )
  ),
  quantity_change integer NOT NULL CHECK (quantity_change <> 0),
  source_type text,
  source_id uuid,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS manager_sessions_manager_idx
  ON public.manager_sessions(manager_id);

CREATE INDEX IF NOT EXISTS customers_manager_idx
  ON public.customers(manager_id);

CREATE INDEX IF NOT EXISTS sales_manager_created_idx
  ON public.sales(manager_id, created_at DESC);

CREATE INDEX IF NOT EXISTS payments_sale_idx
  ON public.payments(sale_id);

CREATE INDEX IF NOT EXISTS inventory_movements_created_idx
  ON public.inventory_movements(created_at DESC);

-- All new tables are server-only. No browser-facing policies.
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manager_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

COMMIT;

-- FIFO allocation and idempotent inventory movement support
BEGIN;

ALTER TABLE public.inventory_movements
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS inventory_movements_idempotency_idx
  ON public.inventory_movements(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.inventory_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('online_order', 'manual_sale')),
  source_id uuid NOT NULL,
  batch_id uuid NOT NULL REFERENCES public.inventory_batches(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id, batch_id)
);

CREATE INDEX IF NOT EXISTS inventory_allocations_source_idx
  ON public.inventory_allocations(source_type, source_id);

ALTER TABLE public.inventory_allocations ENABLE ROW LEVEL SECURITY;

-- Opening stock: exactly 10 cards, inserted only once.
INSERT INTO public.inventory_batches
  (batch_code, quantity_produced, remaining_quantity, unit_cost)
VALUES
  ('OPENING-2026-11-23', 10, 10, 234)
ON CONFLICT (batch_code) DO NOTHING;

INSERT INTO public.inventory_movements
  (batch_id, movement_type, quantity_change, source_type, note, idempotency_key)
SELECT
  id, 'opening_stock', 10, 'opening',
  'Initial opening stock of 10 cards',
  'opening-stock-2026-11-23'
FROM public.inventory_batches
WHERE batch_code = 'OPENING-2026-11-23'
ON CONFLICT (idempotency_key) DO NOTHING;

COMMIT;
