BEGIN;

-- TapSmart Store: sales, customers, managers, FIFO inventory and payment ledger.
-- Server-only access: application routes must authenticate and authorize every action.
-- Do not run this migration against the NFC platform database.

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
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (username = lower(username))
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
    remaining_quantity >= 0 AND remaining_quantity <= quantity_produced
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
  cost_of_goods numeric(12,2) NOT NULL DEFAULT 0 CHECK (cost_of_goods >= 0),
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
      'opening_stock', 'production', 'online_sale', 'manual_sale',
      'cancellation_restore', 'damaged', 'adjustment'
    )
  ),
  quantity_change integer NOT NULL CHECK (quantity_change <> 0),
  source_type text,
  source_id uuid,
  note text,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS inventory_movements_idempotency_idx
  ON public.inventory_movements(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.inventory_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL
    CHECK (source_type IN ('online_order', 'manual_sale')),
  source_id uuid NOT NULL,
  batch_id uuid NOT NULL REFERENCES public.inventory_batches(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  restored_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id, batch_id)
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
CREATE INDEX IF NOT EXISTS inventory_allocations_source_idx
  ON public.inventory_allocations(source_type, source_id);

-- Keep all new tables inaccessible to browser roles. The app uses the server-side
-- Supabase service role only; API routes remain responsible for authorization.
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manager_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_allocations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.business_settings FROM anon, authenticated;
REVOKE ALL ON public.sales_managers FROM anon, authenticated;
REVOKE ALL ON public.manager_sessions FROM anon, authenticated;
REVOKE ALL ON public.customers FROM anon, authenticated;
REVOKE ALL ON public.inventory_batches FROM anon, authenticated;
REVOKE ALL ON public.sales FROM anon, authenticated;
REVOKE ALL ON public.payments FROM anon, authenticated;
REVOKE ALL ON public.inventory_movements FROM anon, authenticated;
REVOKE ALL ON public.inventory_allocations FROM anon, authenticated;

GRANT ALL ON public.business_settings TO service_role;
GRANT ALL ON public.sales_managers TO service_role;
GRANT ALL ON public.manager_sessions TO service_role;
GRANT ALL ON public.customers TO service_role;
GRANT ALL ON public.inventory_batches TO service_role;
GRANT ALL ON public.sales TO service_role;
GRANT ALL ON public.payments TO service_role;
GRANT ALL ON public.inventory_movements TO service_role;
GRANT ALL ON public.inventory_allocations TO service_role;

GRANT USAGE, SELECT ON SEQUENCE public.sales_sale_no_seq TO service_role;

-- Seed the opening batch once. Re-running this migration does not add stock twice.
INSERT INTO public.inventory_batches
  (batch_code, quantity_produced, remaining_quantity, unit_cost)
VALUES
  ('OPENING-2026-11-24', 10, 10, 234)
ON CONFLICT (batch_code) DO NOTHING;

INSERT INTO public.inventory_movements
  (batch_id, movement_type, quantity_change, source_type, note, idempotency_key)
SELECT
  b.id,
  'opening_stock',
  10,
  'opening',
  'Initial opening stock: 10 cards at Rs 234 each',
  'opening-stock-2026-11-24'
FROM public.inventory_batches AS b
WHERE b.batch_code = 'OPENING-2026-11-24'
  AND NOT EXISTS (
    SELECT 1
    FROM public.inventory_movements AS m
    WHERE m.idempotency_key = 'opening-stock-2026-11-24'
  );

-- Allocate stock from oldest batch first. Any shortage raises an exception and
-- rolls back the whole surrounding transaction, preventing partial deductions.
CREATE OR REPLACE FUNCTION public.allocate_inventory_fifo(
  p_source_type text,
  p_source_id uuid,
  p_quantity integer,
  p_movement_type text
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_batch record;
  v_left integer := p_quantity;
  v_take integer;
  v_cost numeric(12,2) := 0;
BEGIN
  IF p_source_type IS NULL OR p_source_id IS NULL OR p_movement_type IS NULL OR p_source_type NOT IN ('online_order', 'manual_sale')
     OR p_quantity IS NULL OR p_quantity <= 0
     OR (p_source_type = 'online_order' AND p_movement_type <> 'online_sale')
     OR (p_source_type = 'manual_sale' AND p_movement_type <> 'manual_sale') THEN
    RAISE EXCEPTION 'Invalid inventory allocation request';
  END IF;


  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_source_type),
    pg_catalog.hashtext(p_source_id::text)
  );
  IF EXISTS (
    SELECT 1 FROM public.inventory_allocations
    WHERE source_type = p_source_type
      AND source_id = p_source_id
      AND restored_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Active inventory allocation already exists for this sale';
  END IF;

  FOR v_batch IN
    SELECT id, remaining_quantity, unit_cost
    FROM public.inventory_batches
    WHERE remaining_quantity > 0
    ORDER BY created_at ASC, id ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_left = 0;
    v_take := LEAST(v_left, v_batch.remaining_quantity);

    UPDATE public.inventory_batches
    SET remaining_quantity = remaining_quantity - v_take
    WHERE id = v_batch.id;

    INSERT INTO public.inventory_allocations
      (source_type, source_id, batch_id, quantity, restored_at)
    VALUES
      (p_source_type, p_source_id, v_batch.id, v_take, NULL)
    ON CONFLICT (source_type, source_id, batch_id)
    DO UPDATE SET quantity = EXCLUDED.quantity, restored_at = NULL;

    INSERT INTO public.inventory_movements
      (batch_id, movement_type, quantity_change, source_type, source_id,
       note, idempotency_key)
    VALUES
      (v_batch.id, p_movement_type, -v_take, p_source_type, p_source_id,
       'FIFO stock allocation', gen_random_uuid()::text);

    v_cost := v_cost + (v_take * v_batch.unit_cost);
    v_left := v_left - v_take;
  END LOOP;

  IF v_left > 0 THEN
    RAISE EXCEPTION 'Insufficient stock. Short by % card(s)', v_left;
  END IF;

  RETURN v_cost;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_inventory_allocations(
  p_source_type text,
  p_source_id uuid,
  p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_allocation record;
BEGIN
  IF p_source_type IS NULL
     OR p_source_type NOT IN ('online_order', 'manual_sale')
     OR p_source_id IS NULL THEN
    RAISE EXCEPTION 'Invalid inventory restoration request';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_source_type),
    pg_catalog.hashtext(p_source_id::text)
  );

  FOR v_allocation IN
    SELECT id, batch_id, quantity
    FROM public.inventory_allocations
    WHERE source_type = p_source_type
      AND source_id = p_source_id
      AND restored_at IS NULL
    FOR UPDATE
  LOOP
    UPDATE public.inventory_batches
    SET remaining_quantity = remaining_quantity + v_allocation.quantity
    WHERE id = v_allocation.batch_id
      AND remaining_quantity + v_allocation.quantity <= quantity_produced;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inventory restore would exceed original batch quantity';
    END IF;

    UPDATE public.inventory_allocations
    SET restored_at = now()
    WHERE id = v_allocation.id;

    INSERT INTO public.inventory_movements
      (batch_id, movement_type, quantity_change, source_type, source_id,
       note, idempotency_key)
    VALUES
      (v_allocation.batch_id, 'cancellation_restore',
       v_allocation.quantity, p_source_type, p_source_id,
       p_note, gen_random_uuid()::text);
  END LOOP;
END;
$$;

-- Online order stock lifecycle: verify = deduct; unverify/cancel = restore.
CREATE OR REPLACE FUNCTION public.handle_online_order_inventory()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.payment_verified IS TRUE THEN
      IF NEW.status = 'Cancelled' THEN
        RAISE EXCEPTION 'A cancelled order cannot be payment verified';
      END IF;

      PERFORM public.allocate_inventory_fifo(
        'online_order', NEW.id, NEW.quantity, 'online_sale'
      );
    END IF;
  ELSE
    IF OLD.status = 'Cancelled' AND NEW.status <> 'Cancelled' THEN
      RAISE EXCEPTION 'A cancelled order cannot be reactivated';
    END IF;

    IF OLD.payment_verified = false AND NEW.payment_verified = true THEN
      IF NEW.status = 'Cancelled' THEN
        RAISE EXCEPTION 'A cancelled order cannot be payment verified';
      END IF;

      PERFORM public.allocate_inventory_fifo(
        'online_order', NEW.id, NEW.quantity, 'online_sale'
      );
    ELSIF OLD.payment_verified = true
       AND (NEW.payment_verified = false OR NEW.status = 'Cancelled') THEN
      PERFORM public.restore_inventory_allocations(
        'online_order', NEW.id, 'Online order verification reversed or order cancelled'
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_inventory_insert_verified ON public.orders;
CREATE TRIGGER orders_inventory_insert_verified
AFTER INSERT ON public.orders
FOR EACH ROW
WHEN (NEW.payment_verified IS TRUE)
EXECUTE FUNCTION public.handle_online_order_inventory();

DROP TRIGGER IF EXISTS orders_inventory_transition ON public.orders;
CREATE TRIGGER orders_inventory_transition
AFTER UPDATE OF payment_verified, status ON public.orders
FOR EACH ROW
WHEN (
  OLD.payment_verified IS DISTINCT FROM NEW.payment_verified
  OR OLD.status IS DISTINCT FROM NEW.status
)
EXECUTE FUNCTION public.handle_online_order_inventory();

-- Keep the legacy order status and verification flag consistent.
CREATE OR REPLACE FUNCTION public.guard_online_order_verification_state()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.status IN ('Payment Verified', 'Processing', 'Shipped', 'Delivered')
     AND NEW.payment_verified IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'This order status requires payment verification';
  END IF;
  IF NEW.status = 'Pending'
     AND NEW.payment_verified IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'Pending orders cannot remain payment verified';
  END IF;
  IF NEW.payment_verified IS TRUE AND NEW.status = 'Cancelled' THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'A cancelled order cannot be payment verified';
    ELSIF OLD.payment_verified IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'A cancelled order cannot be payment verified';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE'
     AND OLD.status = 'Cancelled'
     AND NEW.status IS DISTINCT FROM 'Cancelled' THEN
    RAISE EXCEPTION 'A cancelled order cannot be reactivated';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_verification_state_guard ON public.orders;
CREATE TRIGGER orders_verification_state_guard
BEFORE INSERT OR UPDATE OF status, payment_verified ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.guard_online_order_verification_state();

-- Protect inventory accounting inputs from edits after stock has been allocated.
CREATE OR REPLACE FUNCTION public.guard_inventory_source_edits()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN
    IF OLD.payment_verified IS TRUE
       AND NEW.quantity IS DISTINCT FROM OLD.quantity THEN
      RAISE EXCEPTION 'Quantity cannot be changed after an order is payment verified';
    END IF;

    IF NEW.payment_verified IS TRUE
       AND NEW.quantity IS DISTINCT FROM OLD.quantity THEN
      RAISE EXCEPTION 'Change order quantity before payment verification';
    END IF;
  ELSIF TG_TABLE_NAME = 'sales' THEN
    IF NEW.quantity IS DISTINCT FROM OLD.quantity
       OR NEW.unit_price IS DISTINCT FROM OLD.unit_price
       OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
       OR NEW.cost_of_goods IS DISTINCT FROM OLD.cost_of_goods
       OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.manager_id IS DISTINCT FROM OLD.manager_id THEN
      RAISE EXCEPTION 'Recorded sale details are immutable; cancel and record a corrected sale';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_inventory_input_guard ON public.orders;
CREATE TRIGGER orders_inventory_input_guard
BEFORE UPDATE OF quantity, payment_verified ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.guard_inventory_source_edits();

DROP TRIGGER IF EXISTS sales_inventory_input_guard ON public.sales;
CREATE TRIGGER sales_inventory_input_guard
BEFORE UPDATE OF quantity, unit_price, subtotal, cost_of_goods, customer_id, manager_id ON public.sales
FOR EACH ROW
EXECUTE FUNCTION public.guard_inventory_source_edits();

-- Manual sale insertion deducts FIFO stock before the row is saved and
-- writes the calculated batch cost into NEW, avoiding a second UPDATE.
CREATE OR REPLACE FUNCTION public.handle_manual_sale_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_cost numeric(12,2);
BEGIN
  IF NEW.status = 'Recorded' THEN
    v_cost := public.allocate_inventory_fifo(
      'manual_sale', NEW.id, NEW.quantity, 'manual_sale'
    );
    NEW.cost_of_goods := v_cost;
  ELSE
    NEW.cost_of_goods := 0;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sales_inventory_insert ON public.sales;
CREATE TRIGGER sales_inventory_insert
BEFORE INSERT ON public.sales
FOR EACH ROW
EXECUTE FUNCTION public.handle_manual_sale_insert();

CREATE OR REPLACE FUNCTION public.handle_manual_sale_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF OLD.status = 'Cancelled' AND NEW.status <> 'Cancelled' THEN
    RAISE EXCEPTION 'A cancelled sale cannot be reactivated';
  END IF;

  IF OLD.status = 'Recorded' AND NEW.status = 'Cancelled' THEN
    PERFORM public.restore_inventory_allocations(
      'manual_sale', NEW.id, 'Manual sale cancelled'
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sales_inventory_status ON public.sales;
CREATE TRIGGER sales_inventory_status
AFTER UPDATE OF status ON public.sales
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.handle_manual_sale_status();

-- Prevent verified payments from exceeding the sale subtotal.
CREATE OR REPLACE FUNCTION public.validate_sale_payment_total()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_subtotal numeric(12,2);
  v_sale_status text;
  v_already_verified numeric(12,2);
BEGIN
  IF NEW.status IS DISTINCT FROM 'Verified' THEN
    NEW.verified_at := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    PERFORM s.id
    FROM public.sales AS s
    WHERE s.id IN (OLD.sale_id, NEW.sale_id)
    ORDER BY s.id
    FOR UPDATE;
  ELSE
    PERFORM s.id
    FROM public.sales AS s
    WHERE s.id = NEW.sale_id
    FOR UPDATE;
  END IF;

  SELECT subtotal, status
  INTO v_subtotal, v_sale_status
  FROM public.sales
  WHERE id = NEW.sale_id;

  IF NOT FOUND OR v_sale_status = 'Cancelled' THEN
    RAISE EXCEPTION 'Payment cannot be verified for a missing or cancelled sale';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT COALESCE(sum(amount), 0)
    INTO v_already_verified
    FROM public.payments
    WHERE sale_id = NEW.sale_id
      AND status = 'Verified'
      AND id <> OLD.id;
  ELSE
    SELECT COALESCE(sum(amount), 0)
    INTO v_already_verified
    FROM public.payments
    WHERE sale_id = NEW.sale_id
      AND status = 'Verified';
  END IF;

  IF v_already_verified + NEW.amount > v_subtotal THEN
    RAISE EXCEPTION 'Verified payments cannot exceed the sale subtotal';
  END IF;

  NEW.verified_at := COALESCE(NEW.verified_at, now());
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS payments_verify_total ON public.payments;
CREATE TRIGGER payments_verify_total
BEFORE INSERT OR UPDATE OF sale_id, amount, status ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.validate_sale_payment_total();

-- Production batch creation: captures the current configurable unit cost.
CREATE OR REPLACE FUNCTION public.record_inventory_production(
  p_batch_code text,
  p_quantity integer,
  p_unit_cost numeric DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_cost numeric(10,2);
  v_id uuid;
BEGIN
  IF p_batch_code IS NULL OR length(trim(p_batch_code)) < 3
     OR p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Invalid production batch details';
  END IF;

  IF p_unit_cost IS NULL THEN
    SELECT production_cost_per_card INTO v_cost
    FROM public.business_settings WHERE id = 1;
  ELSE
    v_cost := p_unit_cost;
  END IF;

  IF v_cost IS NULL OR v_cost < 0 OR v_cost::text IN ('NaN', 'Infinity', '-Infinity') THEN
    RAISE EXCEPTION 'Invalid production unit cost';
  END IF;

  INSERT INTO public.inventory_batches
    (batch_code, quantity_produced, remaining_quantity, unit_cost)
  VALUES
    (trim(p_batch_code), p_quantity, p_quantity, v_cost)
  RETURNING id INTO v_id;

  INSERT INTO public.inventory_movements
    (batch_id, movement_type, quantity_change, source_type, source_id,
     note, idempotency_key)
  VALUES
    (v_id, 'production', p_quantity, 'production', v_id,
     'Production batch received', gen_random_uuid()::text);

  RETURN v_id;
END;
$$;

-- Positive adjustment adds a separately costed batch. Negative adjustment
-- removes stock FIFO; use movement type 'damaged' for damaged cards.
CREATE OR REPLACE FUNCTION public.record_inventory_adjustment(
  p_quantity_change integer,
  p_note text,
  p_movement_type text DEFAULT 'adjustment',
  p_unit_cost numeric DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_batch record;
  v_left integer;
  v_take integer;
  v_cost numeric(10,2);
  v_new_batch uuid;
BEGIN
  IF p_quantity_change IS NULL OR p_quantity_change = 0
     OR p_quantity_change = -2147483648
     OR p_movement_type IS NULL
     OR p_movement_type NOT IN ('damaged', 'adjustment') THEN
    RAISE EXCEPTION 'Invalid inventory adjustment';
  END IF;

  IF p_quantity_change > 0 THEN
    IF p_unit_cost IS NULL THEN
      SELECT production_cost_per_card INTO v_cost
      FROM public.business_settings WHERE id = 1;
    ELSE
      v_cost := p_unit_cost;
    END IF;

    IF v_cost IS NULL OR v_cost < 0 OR v_cost::text IN ('NaN', 'Infinity', '-Infinity') THEN
      RAISE EXCEPTION 'A valid unit cost is required for added stock';
    END IF;

    v_new_batch := gen_random_uuid();
    INSERT INTO public.inventory_batches
      (id, batch_code, quantity_produced, remaining_quantity, unit_cost)
    VALUES
      (v_new_batch, 'ADJ-' || replace(v_new_batch::text, '-', ''),
       p_quantity_change, p_quantity_change, v_cost);

    INSERT INTO public.inventory_movements
      (batch_id, movement_type, quantity_change, source_type, source_id,
       note, idempotency_key)
    VALUES
      (v_new_batch, p_movement_type, p_quantity_change, 'adjustment',
       v_new_batch, p_note, gen_random_uuid()::text);
    RETURN;
  END IF;

  v_left := abs(p_quantity_change);
  FOR v_batch IN
    SELECT id, remaining_quantity
    FROM public.inventory_batches
    WHERE remaining_quantity > 0
    ORDER BY created_at ASC, id ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_left = 0;
    v_take := LEAST(v_left, v_batch.remaining_quantity);

    UPDATE public.inventory_batches
    SET remaining_quantity = remaining_quantity - v_take
    WHERE id = v_batch.id;

    INSERT INTO public.inventory_movements
      (batch_id, movement_type, quantity_change, source_type, source_id,
       note, idempotency_key)
    VALUES
      (v_batch.id, p_movement_type, -v_take, 'adjustment', NULL,
       p_note, gen_random_uuid()::text);

    v_left := v_left - v_take;
  END LOOP;

  IF v_left > 0 THEN
    RAISE EXCEPTION 'Insufficient stock for adjustment. Short by % card(s)', v_left;
  END IF;
END;
$$;

-- Only the server service role can invoke the privileged RPCs.
REVOKE ALL ON FUNCTION public.allocate_inventory_fifo(text, uuid, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_inventory_allocations(text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_online_order_inventory() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_manual_sale_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_manual_sale_status() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_sale_payment_total() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_online_order_verification_state() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_inventory_source_edits() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_inventory_production(text, integer, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_inventory_adjustment(integer, text, text, numeric) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.record_inventory_production(text, integer, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_inventory_adjustment(integer, text, text, numeric) TO service_role;

COMMIT;
