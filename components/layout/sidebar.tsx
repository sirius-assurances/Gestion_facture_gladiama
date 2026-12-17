"use client";

import Link from "next/link";
import Image from "next/image";
import { Building2, FileText, Gauge, Home, LogOut, MapPin, ShieldCheck, Truck, Users } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useSignOut } from "@/components/layout/use-sign-out";
import { getCurrentUserRole } from "@/app/actions/pointage";

const facturationItems = [
  { href: "/", label: "Accueil", icon: Home },
  { href: "/invoices", label: "Factures", icon: FileText },
  { href: "/clients", label: "Clients", icon: Users },
];

const pointageItems = [
  { href: "/suivi/societes", label: "Sociétés", icon: Building2 },
  { href: "/suivi/camions", label: "Camions", icon: Truck },
  { href: "/suivi/carrieres", label: "Carrières", icon: MapPin },
  { href: "/suivi/pointeurs", label: "Pointeurs", icon: Users },
  { href: "/suivi/factures", label: "Factures pointage", icon: FileText },
  { href: "/suivi/utilisateurs", label: "Utilisateurs", icon: ShieldCheck },
];

/**
 * One sidebar for the whole app, not two chromes that swap depending on the
 * path — a DG account manages invoicing and the quarry trucks from the same
 * place, so both sections live in this single nav rather than behind a
 * context switch. Only a pure field pointeur gets a different, minimal
 * mobile shell (see app/(pointage)/pointage/layout.tsx) — they have no
 * business in invoicing at all, so there's nothing here to merge for them.
 *
 * Order for a DG account: Tableau de bord first (what they check first),
 * then the existing facturation tabs, then the rest of the pointage tabs.
 */
export default function Sidebar() {
  const pathname = usePathname();
  const signOut = useSignOut();
  const [role, setRole] = useState<"dg" | "pointeur" | "facturation" | null>(null);

  useEffect(() => {
    getCurrentUserRole().then(setRole);
  }, []);

  const isDg = role === "dg";
  const isPointeur = role === "pointeur";

  const items = isPointeur
    ? []
    : [
        ...(isDg ? [{ href: "/suivi", label: "Tableau de bord", icon: Gauge }] : []),
        ...facturationItems,
        ...(isDg ? pointageItems : []),
      ];

  const pointeurHref = isPointeur ? "/pointage" : null;

  return (
    <aside className="fixed inset-y-0 left-0 hidden w-[248px] flex-col overflow-y-auto bg-[#172238] px-7 py-8 text-white lg:flex">
      <Link className="mb-10 flex items-center gap-3" href="/">
        <Image alt="GLADIAMA SUARL" className="h-auto w-40 object-contain" src="/images/logo-gladiama.png" width={160} height={80} priority />
      </Link>

      <nav className="space-y-2 text-sm">
        {items.map(({ href, label, icon: Icon }) => {
          const isActive = href === "/" || href === "/suivi" ? pathname === href : pathname.startsWith(href);
          return (
            <Link
              aria-current={isActive ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-4 py-3 ${
                isActive ? "bg-white/10 font-semibold text-white" : "text-white/60 hover:bg-white/10 hover:text-white"
              }`}
              href={href}
              key={href}
            >
              <Icon size={18} /> {label}
            </Link>
          );
        })}

        {pointeurHref && (
          <Link
            className="flex items-center gap-3 rounded-xl px-4 py-3 text-white/60 hover:bg-white/10 hover:text-white"
            href={pointeurHref}
          >
            <Truck size={18} /> Pointage
          </Link>
        )}
      </nav>

      <button
        className="mt-auto inline-flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-white/60 hover:bg-white/10 hover:text-white"
        onClick={signOut}
        type="button"
      >
        <LogOut size={18} /> Déconnexion
      </button>
    </aside>
  );
}
