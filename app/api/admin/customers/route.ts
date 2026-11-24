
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

  const { data, error } = await client
    .from("customers")
    .select("id, full_name, phone, address, notes, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Customers GET error:", error.message);
    return NextResponse.json({ error: "Could not load customers" }, { status: 500 });
  }

  return NextResponse.json({ customers: data ?? [] });
}

export async function PATCH(req: Request) {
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
  const id = typeof input.id === "string" ? input.id : "";
  const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  const address = typeof input.address === "string" ? input.address.trim() : "";
  const notes = typeof input.notes === "string" ? input.notes.trim() : "";

  if (!id || fullName.length < 2 || fullName.length > 100 || phone.length < 7 || phone.length > 20) {
    return NextResponse.json({ error: "Enter valid customer details" }, { status: 400 });
  }

  const client = db();
  if (!client) {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }

  const { data, error } = await client
    .from("customers")
    .update({
      full_name: fullName,
      phone,
      address: address || null,
      notes: notes || null,
    })
    .eq("id", id)
    .select("id, full_name, phone, address, notes, created_at")
    .single();

  if (error) {
    console.error("Customer PATCH error:", error.message);
    return NextResponse.json({ error: "Could not update customer" }, { status: 400 });
  }

  return NextResponse.json({ customer: data });
}
