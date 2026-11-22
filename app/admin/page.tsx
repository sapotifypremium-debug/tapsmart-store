
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { getSettings } from "@/lib/settings";
import AdminPanel from "@/components/AdminPanel";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "TapSmart Admin",
  robots: { index: false, follow: false },
};

export default async function Admin() {
  // Always await the asynchronous authentication check.
  if (!(await isAdmin())) {
    redirect("/admin/login");
  }

  const client = db();

  const { data, error } = client
    ? await client
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500)
    : { data: [], error: null };

  if (error) {
    console.error("Admin orders fetch error:", error);
  }

  return (
    <AdminPanel
      orders={data ?? []}
      settings={await getSettings()}
      dbReady={!!client}
    />
  );
}
