"use client";

import { useState } from "react";

export default function ManagerLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");

    try {
      const r = await fetch("/api/manager/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await r.json();

      if (r.ok) {
        location.href = "/manager";
        return;
      }

      setErr(data.error || "Login failed.");
    } catch {
      setErr("Unable to connect. Please try again.");
    }

    setBusy(false);
  }

  return (
    <main className="grid min-h-screen place-items-center px-5">
      <form
        onSubmit={go}
        className="w-full max-w-sm rounded-3xl border border-navy-700 bg-navy-900 p-8"
      >
        <h1 className="font-display text-2xl font-bold">
          TapSmart Manager
        </h1>
        <p className="mt-2 text-sm text-ivory/60">
          Sign in to your sales account
        </p>

        <label htmlFor="username" className="mt-6 block">
          Username
        </label>
        <input
          id="username"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="field"
          required
        />

        <label htmlFor="password" className="mt-4 block">
          Password
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="field"
          required
        />

        {err && (
          <p className="mt-3 text-sm text-[#f3a79e]" role="alert">
            {err}
          </p>
        )}

        <button
          disabled={busy || !username.trim() || !password}
          className="mt-5 w-full rounded-full bg-gold-400 py-3 font-bold text-navy-950 disabled:opacity-40"
        >
          {busy ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </main>
  );
}
