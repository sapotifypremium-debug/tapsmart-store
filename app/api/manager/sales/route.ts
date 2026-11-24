import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { getManagerSession } from "@/lib/manager/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const manager = await getManagerSession();

  if (!manager) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const client = db();

  if (!client) {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }

  const [customersResult, salesResult] = await Promise.all([
    client.from("customers")
      .select("id, full_name, phone, address, notes, created_at")
      .eq("manager_id", manager.id)
      .order("created_at", { ascending: false }),

    client.from("sales")
      .select("id, sale_no, customer_id, quantity, unit_price, subtotal, cost_of_goods, status, created_at")
      .eq("manager_id", manager.id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (customersResult.error || salesResult.error) {
    console.error("Manager sales GET error:", customersResult.error?.message, salesResult.error?.message);
    return NextResponse.json({ error: "Could not load sales data" }, { status: 500 });
  }

  const sales = salesResult.data ?? [];
  const saleIds = sales.map((sale) => sale.id);

  let payments: any[] = [];

  if (saleIds.length) {
    const result = await client.from("payments")
      .select("id, sale_id, amount, payment_method, reference, status, verified_at, created_at")
      .in("sale_id", saleIds)
      .order("created_at", { ascending: false });

    if (result.error) {
      console.error("Manager payments GET error:", result.error.message);
      return NextResponse.json({ error: "Could not load payment data" }, { status: 500 });
    }

    payments = result.data ?? [];
  }

  return NextResponse.json({
    manager: {
      id: manager.id,
      fullName: manager.fullName,
      username: manager.username,
    },
        customers: customersResult.data ?? [],
    sales,
    payments,
  });
}

export async function POST(req: Request) {
  const manager = await getManagerSession();

  if (!manager) {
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

  if (input.action === "customer") {
    const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
    const phone = typeof input.phone === "string" ? input.phone.trim() : "";
    const address = typeof input.address === "string" ? input.address.trim() : "";
    const notes = typeof input.notes === "string" ? input.notes.trim() : "";

    if (fullName.length < 2 || fullName.length > 100 || phone.length < 7 || phone.length > 20) {
      return NextResponse.json({ error: "Enter a valid customer name and phone number" }, { status: 400 });
    }

    const { data, error } = await client.from("customers")
      .insert({
        full_name: fullName,
        phone,
        address: address || null,
        notes: notes || null,
        manager_id: manager.id,
      })
      .select("id, full_name, phone, address, notes, created_at")
      .single();

    if (error) {
      console.error("Manager customer insert error:", error.message);
      return NextResponse.json({ error: "Could not create customer" }, { status: 500 });
    }

    return NextResponse.json({ customer: data }, { status: 201 });
  }

  if (input.action === "sale") {
    const customerId = typeof input.customerId === "string" && input.customerId
      ? input.customerId
      : null;

    const quantity = Number(input.quantity);
    const unitPrice = Number(input.unitPrice);

    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) {
      return NextResponse.json({ error: "Enter a valid sale quantity" }, { status: 400 });
    }

    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 10000000) {
      return NextResponse.json({ error: "Enter a valid unit price" }, { status: 400 });
    }

    if (customerId) {
      const { data: customer, error: customerError } = await client.from("customers")
        .select("id")
        .eq("id", customerId)
        .eq("manager_id", manager.id)
        .maybeSingle();

      if (customerError || !customer) {
        return NextResponse.json({ error: "Customer not found in your account" }, { status: 403 });
      }
    }

    const subtotal = Math.round(quantity * unitPrice * 100) / 100;

    const { data, error } = await client.from("sales")
      .insert({
        customer_id: customerId,
        manager_id: manager.id,
        quantity,
        unit_price: unitPrice,
        subtotal,
        status: "Recorded",
      })
      .select("id, sale_no, customer_id, quantity, unit_price, subtotal, cost_of_goods, status, created_at")
      .single();

    if (error) {
      console.error("Manager sale insert error:", error.code, error.message);
      return NextResponse.json({ error: "Could not record sale. Check available stock and customer." }, { status: 400 });
    }

    return NextResponse.json({ sale: data }, { status: 201 });
  }

  if (input.action === "payment") {
    const saleId = typeof input.saleId === "string" ? input.saleId : "";
    const amount = Number(input.amount);
    const paymentMethod = typeof input.paymentMethod === "string" ? input.paymentMethod.trim() : "";
    const reference = typeof input.reference === "string" ? input.reference.trim() : "";

    if (!saleId || !Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
      return NextResponse.json({ error: "Enter a valid sale and payment amount" }, { status: 400 });
    }

    const { data: sale, error: saleError } = await client.from("sales")
      .select("id, status")
      .eq("id", saleId)
      .eq("manager_id", manager.id)
      .maybeSingle();

    if (saleError || !sale || sale.status !== "Recorded") {
      return NextResponse.json({ error: "Sale not found in your account" }, { status: 403 });
    }

    const { data, error } = await client.from("payments")
      .insert({
        sale_id: saleId,
        amount,
        payment_method: paymentMethod || null,
        reference: reference || null,
        status: "Pending",
        entered_by_manager_id: manager.id,
      })
      .select("id, sale_id, amount, payment_method, reference, status, created_at")
      .single();

    if (error) {
      console.error("Manager payment insert error:", error.code, error.message);
      return NextResponse.json({ error: "Could not record payment. Check the sale balance." }, { status: 400 });
    }

    return NextResponse.json({ payment: data }, { status: 201 });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}