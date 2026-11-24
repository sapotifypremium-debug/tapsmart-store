import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";

const STATUSES = [
  "Pending",
  "Payment Verified",
  "Processing",
  "Shipped",
  "Delivered",
  "Cancelled",
];

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid order ID" }, { status: 400 });
  }

  const client = db();

  if (!client) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const body = await req.json().catch(() => null);

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  if (
    body.status !== undefined &&
    (typeof body.status !== "string" || !STATUSES.includes(body.status))
  ) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  if (
    body.payment_verified !== undefined &&
    typeof body.payment_verified !== "boolean"
  ) {
    return NextResponse.json({ error: "Invalid payment verification value" }, { status: 400 });
  }

  if (body.status === undefined && body.payment_verified === undefined) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const { data: current, error: fetchError } = await client
    .from("orders")
    .select("id, status, payment_verified")
    .eq("id", id)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json({ error: "Could not load order" }, { status: 500 });
  }

  if (!current) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  if (current.status === "Cancelled" && body.payment_verified === true) {
    return NextResponse.json({ error: "Cancelled orders cannot be re-verified" }, { status: 400 });
  }

  if (current.status === "Cancelled" && body.status && body.status !== "Cancelled") {
    return NextResponse.json({ error: "Cancelled orders cannot be reactivated" }, { status: 400 });
  }

  let nextStatus = body.status ?? current.status;
  let nextVerified = body.payment_verified ?? current.payment_verified;

  if (body.payment_verified === false) {
    nextVerified = false;
    nextStatus = current.status === "Cancelled" ? "Cancelled" : "Pending";
  }

  if (body.payment_verified === true && body.status === "Cancelled") {
    return NextResponse.json({ error: "A cancelled order cannot be newly verified" }, { status: 400 });
  }

  if (body.payment_verified === true && !body.status) {
    nextStatus = "Payment Verified";
  }

  if (nextStatus === "Pending") {
    nextVerified = false;
  }

  if (
    ["Payment Verified", "Processing", "Shipped", "Delivered"].includes(nextStatus) &&
    nextVerified !== true
  ) {
    return NextResponse.json({ error: "Payment must be verified before this status" }, { status: 400 });
  }

  if (nextStatus === "Cancelled" && body.payment_verified === true && !current.payment_verified) {
    return NextResponse.json({ error: "A cancelled order cannot be newly verified" }, { status: 400 });
  }

  const { data: updated, error: updateError } = await client
    .from("orders")
    .update({
      status: nextStatus,
      payment_verified: nextVerified,
    })
    .eq("id", id)
    .eq("status", current.status)
    .eq("payment_verified", current.payment_verified)
    .select("id")
    .maybeSingle();

  if (updateError) {
    console.error("Order update failed:", updateError);
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }

  if (!updated) {
    return NextResponse.json({ error: "Order changed during update. Refresh and try again." }, { status: 409 });
  }

  return NextResponse.json({ ok: true });
}
