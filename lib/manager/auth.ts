import crypto from "crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/supabase";

const COOKIE = "ts_manager";
const TTL = 60 * 60 * 8;

const sha256 = (value: string) =>
  crypto.createHash("sha256").update(value).digest("hex");

function scrypt(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}

export async function hashManagerPassword(password: string) {
  if (password.length < 8 || password.length > 128) {
    throw new Error("Password must be 8–128 characters.");
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt);

  return `scrypt$${salt}$${hash.toString("hex")}`;
}

export async function verifyManagerPassword(
  password: string,
  stored: string
): Promise<boolean> {
  try {
    const [algorithm, salt, expected] = stored.split("$");

    if (
      algorithm !== "scrypt" ||
      !/^[a-f0-9]{32}$/.test(salt) ||
      !/^[a-f0-9]{128}$/.test(expected) ||
      password.length > 128
    ) {
      return false;
    }

    const actual = await scrypt(password, salt);
    const expectedBuffer = Buffer.from(expected, "hex");

    return crypto.timingSafeEqual(actual, expectedBuffer);
  } catch {
    return false;
  }
}

export async function createManagerSession(managerId: string) {
  const client = db();
  if (!client) throw new Error("Database unavailable.");

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + TTL).toISOString();

  const { error } = await client.from("manager_sessions").insert({
    manager_id: managerId,
    token_hash: sha256(token),
    expires_at: expiresAt,
  });

  if (error) throw new Error("Could not create manager session.");

  const cookieStore = await cookies();

  cookieStore.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: TTL,
  });
}

export async function getManagerSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE)?.value;

  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;

  const client = db();
  if (!client) return null;

  const { data: session, error } = await client
    .from("manager_sessions")
    .select("id, manager_id, expires_at")
    .eq("token_hash", sha256(token))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  if (error || !session) return null;

  const { data: manager, error: managerError } = await client
    .from("sales_managers")
    .select("id, full_name, username, is_active")
    .eq("id", session.manager_id)
    .eq("is_active", true)
    .maybeSingle();

  if (managerError || !manager) return null;

  return {
    id: manager.id,
    fullName: manager.full_name,
    username: manager.username,
  };
}

export async function clearManagerSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE)?.value;

  if (token && /^[a-f0-9]{64}$/.test(token)) {
    const client = db();

    if (client) {
      await client
        .from("manager_sessions")
        .delete()
        .eq("token_hash", sha256(token));
    }
  }

  cookieStore.delete(COOKIE);
}
