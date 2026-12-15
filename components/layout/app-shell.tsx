"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import MobileNav from "@/components/layout/mobile-nav";
import Sidebar from "@/components/layout/sidebar";
import { getCurrentUserRole } from "@/app/actions/pointage";

/**
 * Navigation is defined once here instead of being repeated by every page,
 * which is how the desktop sidebar ended up existing on the dashboard only
 * while the other pages still offset their content for it.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (pathname === "/login" || pathname.startsWith("/pointage") || pathname.startsWith("/transparence")) return;
    getCurrentUserRole().then((role) => {
      if (role === "pointeur") router.replace("/pointage");
    });
  }, [pathname, router]);

  // /suivi (the DG's pointage space) now shares this exact chrome — Sidebar
  // and MobileNav already fold its links in for a dg account. Only /pointage
  // (the field pointeur's minimal mobile screen) and /login stay outside it:
  // a pointeur has no business in the facturation/DG nav at all.
  if (pathname === "/login" || pathname.startsWith("/pointage") || pathname.startsWith("/transparence")) {
    return <>{children}</>;
  }

  return (
    <>
      <Sidebar />
      {/* pb clears MobileNav, which is fixed to the viewport bottom on mobile
          and would otherwise sit on top of each page's last rows/buttons. */}
      <div className="pb-24 lg:pb-0 lg:pl-[248px]">{children}</div>
      <MobileNav />
    </>
  );
}
