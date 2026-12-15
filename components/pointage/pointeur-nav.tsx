"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, History, LogOut, User } from "lucide-react";
import { useSignOut } from "@/components/layout/use-sign-out";

const items = [
  { href: "/pointage", label: "Saisie", icon: ClipboardList },
  { href: "/pointage/historique", label: "Historique", icon: History },
  { href: "/pointage/profil", label: "Profil", icon: User },
];

export default function PointeurNav() {
  const pathname = usePathname();
  const signOut = useSignOut();

  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-[#e4e3dd] bg-white/95 px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-lg dark:border-white/10 dark:bg-[#131b2c]/95">
      <div className="mx-auto grid max-w-md grid-cols-4">
        {items.map(({ href, label, icon: Icon }) => {
          const isActive = pathname === href;
          return (
            <Link
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[10px] font-semibold transition ${
                isActive
                  ? "text-[#e8712b]"
                  : "text-[#6f7885] active:bg-[#f5f4f0] dark:text-white/50 dark:active:bg-white/5"
              }`}
              href={href}
              key={href}
            >
              <div className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                isActive ? "bg-[#fff1df] dark:bg-[#e8712b]/20" : ""
              }`}>
                <Icon size={18} strokeWidth={isActive ? 2.5 : 2} />
              </div>
              <span>{label}</span>
            </Link>
          );
        })}
        <button
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[10px] font-semibold text-[#6f7885] transition active:bg-[#f5f4f0] dark:text-white/50 dark:active:bg-white/5"
          onClick={signOut}
          type="button"
        >
          <div className="flex h-8 w-8 items-center justify-center">
            <LogOut size={18} />
          </div>
          <span>Quitter</span>
        </button>
      </div>
    </nav>
  );
}
