import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const client = db();
  if (!client) {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }

  const [batches, movements] = await Promise.all([
    client.from("inventory_batches").select("*").order("created_at", { ascending: false }),
    client.from("inventory_movements").select("*").order("created_at", { ascending: false }).limit(100),
  ]);

  if (batches.error || movements.error) {
    console.error("Inventory GET error:", batches.error?.message, movements.error?.message);
    return NextResponse.json({ error: "Could not load inventory" }, { status: 500 });
  }

  const totalStock = (batches.data ?? []).reduce(
    (sum, batch) => sum + Number(batch.remaining_quantity || 0), 0
  );

  return NextResponse.json({
    batches: batches.data ?? [],
    movements: movements.data ?? [],
    totalStock,
  });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const client = db();

  if (!client) {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }

  if (input.action === "production") {
    const batchCode = typeof input.batchCode === "string" ? input.batchCode.trim() : "";
    const quantity = Number(input.quantity);
    const unitCost = input.unitCost === "" || input.unitCost == null
      ? null
      : Number(input.unitCost);

    if (batchCode.length < 3 || batchCode.length > 60) {
      return NextResponse.json({ error: "Batch code must be 3–60 characters" }, { status: 400 });
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) {
      return NextResponse.json({ error: "Enter a valid production quantity" }, { status: 400 });
    }
    if (unitCost !== null && (!Number.isFinite(unitCost) || unitCost <= 0 || unitCost > 1000000)) {
      return NextResponse.json({ error: "Enter a valid unit cost" }, { status: 400 });
    }

    const { data, error } = await client.rpc("record_inventory_production", {
      p_batch_code: batchCode,
      p_quantity: quantity,
      p_unit_cost: unitCost,
    });

    if (error) {
      console.error("Inventory production error:", error.message);
      return NextResponse.json({ error: "Could not record production. Check the batch code and try again." }, { status: 400 });
    }

    return NextResponse.json({ success: true, batchId: data });
  }

  if (input.action === "adjustment") {
    const quantityChange = Number(input.quantityChange);
    const note = typeof input.note === "string" ? input.note.trim() : "";
    const movementType = input.movementType === "damaged" ? "damaged" : "adjustment";
    const unitCost = input.unitCost === "" || input.unitCost == null
      ? null
      : Number(input.unitCost);

    if (!Number.isInteger(quantityChange) || quantityChange === 0 || Math.abs(quantityChange) > 100000) {
      return NextResponse.json({ error: "Enter a valid stock change" }, { status: 400 });
    }
    if (note.length < 3 || note.length > 200) {
      return NextResponse.json({ error: "Note must be 3–200 characters" }, { status: 400 });
    }
    if (movementType === "damaged" && quantityChange > 0) {
      return NextResponse.json({ error: "Damaged stock quantity must be negative" }, { status: 400 });
    }
    if (unitCost !== null && (!Number.isFinite(unitCost) || unitCost <= 0 || unitCost > 1000000)) {
      return NextResponse.json({ error: "Enter a valid unit cost" }, { status: 400 });
    }

    const { error } = await client.rpc("record_inventory_adjustment", {
      p_quantity_change: quantityChange,
      p_note: note,
      p_movement_type: movementType,
      p_unit_cost: unitCost,
    });

    if (error) {
      console.error("Inventory adjustment error:", error.message);
      return NextResponse.json({ error: "Could not adjust stock. Check available stock and try again." }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Invalid inventory action" }, { status: 400 });
}
