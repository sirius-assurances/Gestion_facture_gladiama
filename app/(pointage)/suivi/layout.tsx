import { redirect } from "next/navigation";
import { getUserRole } from "@/lib/auth/roles";

/**
 * DG-only space. The chrome itself (Sidebar/MobileNav) is the main app's —
 * see components/layout/app-shell.tsx — this layout only gates access:
 * anyone else (pointeur or facturation role) is sent home.
 */
export default async function SuiviLayout({ children }: { children: React.ReactNode }) {
  const role = await getUserRole();
  if (role !== "dg") redirect("/");

  return <>{children}</>;
}
