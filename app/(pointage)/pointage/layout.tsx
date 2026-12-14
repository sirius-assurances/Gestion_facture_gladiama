import { redirect } from "next/navigation";
import { getUserRole } from "@/lib/auth/roles";
import PointeurNav from "@/components/pointage/pointeur-nav";

/**
 * Mobile-first space for the field pointeur. A "facturation"-role account
 * (the existing invoicing users, who predate this module) has no business
 * here — redirected home rather than shown an empty/broken screen. A "dg"
 * account is let through too: the DG can pointer for themselves and this is
 * also where they'd notice a UI bug before a pointeur does.
 */
export default async function PointageLayout({ children }: { children: React.ReactNode }) {
  const role = await getUserRole();
  if (role === "facturation" || role === null) redirect("/");

  return (
    <div className="min-h-dvh bg-[#f5f4f0] pb-24">
      {children}
      <PointeurNav />
    </div>
  );
}
