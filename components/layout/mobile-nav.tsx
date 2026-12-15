"use client";

import Link from "next/link";
import { FileText, Gauge, Home, LogOut, Truck, Users } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useSignOut } from "@/components/layout/use-sign-out";
import { getCurrentUserRole } from "@/app/actions/pointage";

const facturationItems = [
  { href: "/", label: "Accueil", icon: Home },
  { href: "/invoices", label: "Factures", icon: FileText },
  { href: "/clients", label: "Clients", icon: Users },
];

// A bottom bar can't hold the full desktop sidebar (9 links), so within
// /suivi it shows this smaller, DG-relevant set instead — not a different
// app, just a narrower set of tabs for a narrower screen. Sociétés,
// Carrières and Pointeurs stay one tap away from the dashboard, or on the
// full sidebar on larger screens.
const pointageItems = [
  { href: "/", label: "Accueil", icon: Home },
  { href: "/suivi", label: "Pointage", icon: Gauge },
  { href: "/suivi/camions", label: "Camions", icon: Truck },
  { href: "/suivi/factures", label: "Factures", icon: FileText },
];

const itemClass = "flex min-h-12 flex-col items-center justify-center gap-1 text-[10px] font-semibold";

export default function MobileNav() {
  const pathname = usePathname();
  const signOut = useSignOut();
  const [role, setRole] = useState<"dg" | "pointeur" | "facturation" | null>(null);

  useEffect(() => {
    getCurrentUserRole().then(setRole);
  }, []);

  const inSuivi = pathname.startsWith("/suivi");
  const isPointeur = role === "pointeur";
  const items = isPointeur
    ? []
    : inSuivi && role === "dg"
      ? pointageItems
      : facturationItems;
  const showPointeurLink = isPointeur;
  const columns = items.length + (showPointeurLink ? 1 : 0) + 1;

  return (
    <nav
      className={`fixed inset-x-0 bottom-0 z-20 grid border-t border-[#e4e3dd] bg-[#fbfaf7]/95 px-4 pb-[calc(0.625rem+env(safe-area-inset-bottom))] pt-2.5 backdrop-blur lg:hidden`}
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {items.map(({ href, label, icon: Icon }) => {
        const isActive = href === "/" || href === "/suivi" ? pathname === href : pathname.startsWith(href);
        return (
          <Link className={`${itemClass} ${isActive ? "text-[#e8712b]" : "text-[#6f7885]"}`} href={href} key={href}>
            <Icon size={19} />
            <span>{label}</span>
          </Link>
        );
      })}

      {showPointeurLink && (
        <Link className={`${itemClass} text-[#6f7885]`} href="/pointage">
          <Truck size={19} />
          <span>Pointage</span>
        </Link>
      )}

      {/* Signing out used to be an unlabelled floating icon covering the
          content; here it is named and out of the way. */}
      <button className={`${itemClass} text-[#6f7885]`} onClick={signOut} type="button">
        <LogOut size={19} />
        <span>Quitter</span>
      </button>
    </nav>
  );
}
