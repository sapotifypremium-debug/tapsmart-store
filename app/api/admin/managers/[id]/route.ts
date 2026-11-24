import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { hashManagerPassword } from "@/lib/manager/auth";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid manager ID" }, { status: 400 });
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
  const updates: Record<string, unknown> = {};
  let revokeSessions = false;

  if (typeof input.isActive === "boolean") {
    updates.is_active = input.isActive;
    if (!input.isActive) revokeSessions = true;
  }

  if (input.password !== undefined) {
    if (typeof input.password !== "string" || input.password.length < 8 || input.password.length > 128) {
      return NextResponse.json({ error: "Password must be 8–128 characters" }, { status: 400 });
    }

    try {
      updates.password_hash = await hashManagerPassword(input.password);
      revokeSessions = true;
    } catch {
      return NextResponse.json({ error: "Invalid password" }, { status: 400 });
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid changes supplied" }, { status: 400 });
  }

  const client = db();
  if (!client) {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }

  const { data, error } = await client
    .from("sales_managers")
    .update(updates)
    .eq("id", id)
    .select("id, full_name, username, is_active, created_at")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "Could not update manager" }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ error: "Manager not found" }, { status: 404 });
  }

  if (revokeSessions) {
    const { error: sessionError } = await client
      .from("manager_sessions")
      .delete()
      .eq("manager_id", id);

    if (sessionError) {
      return NextResponse.json({ error: "Manager updated, but session revocation failed. Retry session cleanup." }, { status: 500 });
    }
  }

  return NextResponse.json({ manager: data });
}
