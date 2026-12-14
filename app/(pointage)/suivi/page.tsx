"use client";

import Link from "next/link";
import { Building2, FileText, MapPin, Truck, Users } from "lucide-react";

const links = [
  { href: "/suivi/societes", label: "Sociétés", description: "Gérer les sociétés et leurs tarifs", icon: Building2 },
  { href: "/suivi/camions", label: "Camions", description: "Gérer la flotte de camions", icon: Truck },
  { href: "/suivi/carrieres", label: "Carrières", description: "Gérer les sites d'extraction", icon: MapPin },
  { href: "/suivi/pointeurs", label: "Pointeurs", description: "Gérer les comptes pointeurs", icon: Users },
  { href: "/suivi/rotations", label: "Rotations", description: "Consulter et contrôler les rotations", icon: Truck },
  { href: "/suivi/factures", label: "Factures pointage", description: "Générer et gérer les factures", icon: FileText },
];

export default function SuiviPage() {
  return (
    <main className="min-h-dvh bg-[#f5f4f0] px-4 py-5 sm:px-8 lg:px-12 lg:py-10">
      <h1 className="mb-1 font-[var(--font-space-grotesk)] text-2xl font-bold tracking-tight text-[#172238] sm:text-3xl">
        Gestion des pointages
      </h1>
      <p className="mb-8 text-sm text-[#6f7885]">
        Administrez les sociétés, camions, carrières et pointeurs.
      </p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {links.map(({ href, label, description, icon: Icon }) => (
          <Link
            className="flex items-start gap-4 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5 transition hover:border-[#d9d8d1] hover:shadow-sm"
            href={href}
            key={href}
          >
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e8712b]/10">
              <Icon className="text-[#e8712b]" size={20} />
            </div>
            <div>
              <p className="font-semibold text-[#172238]">{label}</p>
              <p className="mt-0.5 text-xs text-[#6f7885]">{description}</p>
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}
