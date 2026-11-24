import { redirect } from "next/navigation";
import { getManagerSession } from "@/lib/manager/auth";
import ManagerDashboard from "./ManagerDashboard";

export const dynamic = "force-dynamic";

export default async function ManagerPage() {
  const manager = await getManagerSession();

  if (!manager) {
    redirect("/manager/login");
  }

  return <ManagerDashboard managerName={manager.fullName} />;
}