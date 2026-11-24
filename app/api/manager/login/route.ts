import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import {
  createManagerSession,
  verifyManagerPassword,
} from "@/lib/manager/auth";
import { managerLoginLimiter } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const DUMMY_HASH =
  "scrypt$00000000000000000000000000000000$" +
  "0000000000000000000000000000000000000000000000000000000000000000" +
  "0000000000000000000000000000000000000000000000000000000000000000";

export async function POST(req: Request) {
  const forwardedFor = req.headers.get("x-forwarded-for");
  const ip = forwardedFor?.split(",")[0]?.trim();

  if (!ip && process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Unable to verify request source." },
      { status: 503 }
    );
  }

  try {
    const limit = await managerLoginLimiter.limit(
      ip || "local-development"
    );

    if (!limit.success) {
      const retryAfter = Math.max(
        1,
        Math.ceil((limit.reset - Date.now()) / 1000)
      );

      return NextResponse.json(
        { error: "Too many login attempts. Try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfter) },
        }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Login security service unavailable." },
      { status: 503 }
    );
  }

  const body = await req.json().catch(() => null);
  const username =
    typeof body?.username === "string"
      ? body.username.trim().toLowerCase()
      : "";
  const password =
    typeof body?.password === "string" ? body.password : "";

  if (
    !/^[a-z0-9._-]{3,40}$/.test(username) ||
    password.length < 1 ||
    password.length > 128
  ) {
    await verifyManagerPassword("invalid", DUMMY_HASH);
    return NextResponse.json(
      { error: "Invalid username or password." },
      { status: 401 }
    );
  }

  const client = db();

  if (!client) {
    return NextResponse.json(
      { error: "Database unavailable." },
      { status: 503 }
    );
  }

  const { data: manager, error } = await client
    .from("sales_managers")
    .select("id, password_hash, is_active")
    .eq("username", username)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Login temporarily unavailable." },
      { status: 503 }
    );
  }

  const valid = await verifyManagerPassword(
    password,
    manager?.password_hash || DUMMY_HASH
  );

  if (!manager || !manager.is_active || !valid) {
    return NextResponse.json(
      { error: "Invalid username or password." },
      { status: 401 }
    );
  }

  try {
    await createManagerSession(manager.id);
  } catch {
    return NextResponse.json(
      { error: "Could not create login session." },
      { status: 503 }
    );
  }

  return NextResponse.json({ ok: true });
}
