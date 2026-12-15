import { redirect } from "next/navigation";
import { getUserRole } from "@/lib/auth/roles";
import PointeurNav from "@/components/pointage/pointeur-nav";
import ThemeInit from "@/components/pointage/theme-init";
import AutoLogoutGuard from "@/components/pointage/auto-logout-guard";
import PwaUpdateBanner from "@/components/pointage/pwa-update-banner";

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
    <div className="min-h-dvh bg-[#f5f4f0] pb-24 dark:bg-[#0e1420]">
      {/* Apply the stored theme before first paint to avoid a white flash on
          load in dark mode. Runs synchronously during HTML parse, ahead of
          hydration; ThemeInit then keeps React state in sync. */}
      <script
        dangerouslySetInnerHTML={{
          __html: `try{if(localStorage.getItem('pointage_theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`,
        }}
      />
      <ThemeInit />
      <AutoLogoutGuard enabled={role === "pointeur"} />
      <PwaUpdateBanner />
      {children}
      <PointeurNav />
    </div>
  );
}
