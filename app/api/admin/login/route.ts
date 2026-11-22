
import { NextResponse } from "next/server";
import { passwordOk, setSession } from "@/lib/auth";
import { loginLimiter } from "@/lib/rate-limit";

export async function POST(req: Request) {
  const forwardedFor = req.headers.get("x-forwarded-for");
  const ip = forwardedFor?.split(",")[0]?.trim();

  if (!ip && process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Unable to verify request source." },
      { status: 503 }
    );
  }

  const identifier = ip || "local-development";

  let limit;

  try {
    limit = await loginLimiter.limit(identifier);
  } catch {
    return NextResponse.json(
      { error: "Login security service unavailable. Try again later." },
      { status: 503 }
    );
  }

  if (!limit.success) {
    const retryAfter = Math.max(
      1,
      Math.ceil((limit.reset - Date.now()) / 1000)
    );

    return NextResponse.json(
      { error: "Too many login attempts. Try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfter),
        },
      }
    );
  }

  const body = await req.json().catch(() => ({}));
  const password = body?.password;

  if (typeof password !== "string" || !passwordOk(password)) {
    await new Promise((resolve) => setTimeout(resolve, 600));

    return NextResponse.json(
      { error: "Incorrect password." },
      { status: 401 }
    );
  }

  await setSession();

  return NextResponse.json({ ok: true });
}
