import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { hashManagerPassword } from "@/lib/manager/auth";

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
    .from("sales_managers")
    .select("id, full_name, username, is_active, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Managers GET database error:", error.code, error.message);
    return NextResponse.json({ error: "Could not load managers" }, { status: 500 });
  }

  return NextResponse.json({ managers: data ?? [] });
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
  const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
  const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";

  if (fullName.length < 2 || fullName.length > 80) {
    return NextResponse.json({ error: "Name must be 2–80 characters" }, { status: 400 });
  }

  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    return NextResponse.json({ error: "Username must be 3–40 characters (letters, numbers, ., _ or -)" }, { status: 400 });
  }

  if (password.length < 8 || password.length > 128) {
    return NextResponse.json({ error: "Password must be 8–128 characters" }, { status: 400 });
  }

  const client = db();
  if (!client) {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }

  let passwordHash: string;
  try {
    passwordHash = await hashManagerPassword(password);
  } catch {
    return NextResponse.json({ error: "Invalid password" }, { status: 400 });
  }

  const { data, error } = await client
    .from("sales_managers")
    .insert({
      full_name: fullName,
      username,
      password_hash: passwordHash,
      is_active: true,
    })
    .select("id, full_name, username, is_active, created_at")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "Username already exists" }, { status: 409 });
    }
    return NextResponse.json({ error: "Could not create manager" }, { status: 500 });
  }

  return NextResponse.json({ manager: data }, { status: 201 });
}
