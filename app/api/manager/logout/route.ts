import { NextResponse } from "next/server";
import { clearManagerSession } from "@/lib/manager/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await clearManagerSession();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Logout failed." },
      { status: 503 }
    );
  }
}
