"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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
  // "Quitter" sits one thumb-width from "Profil"; a single tap used to sign
  // out instantly. Require a confirming second tap that auto-resets, so a
  // mis-tap in the field doesn't drop the session (which needs network to
  // restore).
  const [confirmQuit, setConfirmQuit] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(resetTimer.current), []);

  function handleQuit() {
    if (confirmQuit) {
      clearTimeout(resetTimer.current);
      signOut();
      return;
    }
    setConfirmQuit(true);
    resetTimer.current = setTimeout(() => setConfirmQuit(false), 3000);
  }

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
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[10px] font-semibold transition active:bg-[#f5f4f0] dark:active:bg-white/5 ${
            confirmQuit ? "text-[#a33a3a] dark:text-[#e5a0a0]" : "text-[#6f7885] dark:text-white/50"
          }`}
          onClick={handleQuit}
          type="button"
        >
          <div className="flex h-8 w-8 items-center justify-center">
            <LogOut size={18} />
          </div>
          <span>{confirmQuit ? "Confirmer ?" : "Quitter"}</span>
        </button>
      </div>
    </nav>
  );
}
