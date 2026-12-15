"use client";

import { useEffect, useState } from "react";
import { Loader2, LogOut, Mail, MapPin, Moon, Phone, Smartphone, Sun, Truck } from "lucide-react";
import { getMonProfil } from "@/app/actions/pointage";
import { useSignOut } from "@/components/layout/use-sign-out";
import { usePointageTheme } from "@/lib/pointage/use-theme";

type Profil = Awaited<ReturnType<typeof getMonProfil>>;

export default function ProfilPage() {
  const signOut = useSignOut();
  const { theme, toggle } = usePointageTheme();
  const [profil, setProfil] = useState<Profil | null>(null);

  useEffect(() => {
    getMonProfil().then(setProfil);
  }, []);

  if (!profil) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <Loader2 className="animate-spin text-[#e8712b]" size={28} />
      </main>
    );
  }

  const initiales = `${profil.prenom[0] ?? ""}${profil.nom[0] ?? ""}`.toUpperCase();

  return (
    <main className="px-4 pb-4 pt-5 sm:px-8">
      {/* ── Identité ── */}
      <div className="mb-5 flex items-center gap-4 rounded-2xl bg-gradient-to-br from-[#172238] to-[#1e3050] p-4 text-white shadow-lg sm:p-5">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#e8712b] text-xl font-black sm:h-16 sm:w-16 sm:text-2xl">
          {initiales}
        </div>
        <div className="min-w-0">
          <p className="truncate text-base font-bold sm:text-lg">{profil.prenom} {profil.nom}</p>
          <p className="truncate text-xs text-white/60">{profil.email}</p>
          {profil.carriereNom && (
            <p className="mt-1 flex items-center gap-1 text-[11px] text-white/50">
              <MapPin size={11} className="shrink-0" /> {profil.carriereNom}
            </p>
          )}
        </div>
      </div>

      {/* ── Stats semaine ── */}
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#6f7885] dark:text-white/40">
        Cette semaine
      </h2>
      <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-xl bg-white p-3 text-center shadow-sm dark:bg-[#131b2c]">
          <p className="text-lg font-bold text-[#172238] dark:text-white sm:text-xl">{profil.semaine.total}</p>
          <p className="text-[9px] font-semibold text-[#6f7885] dark:text-white/40 sm:text-[10px]">Rotations</p>
        </div>
        <div className="rounded-xl bg-white p-3 text-center shadow-sm dark:bg-[#131b2c]">
          <p className="text-lg font-bold text-[#172238] dark:text-white sm:text-xl">{profil.semaine.petits}</p>
          <p className="text-[9px] font-semibold text-[#6f7885] dark:text-white/40 sm:text-[10px]">Petits</p>
        </div>
        <div className="rounded-xl bg-white p-3 text-center shadow-sm dark:bg-[#131b2c]">
          <p className="text-lg font-bold text-[#172238] dark:text-white sm:text-xl">{profil.semaine.grands}</p>
          <p className="text-[9px] font-semibold text-[#6f7885] dark:text-white/40 sm:text-[10px]">Grands</p>
        </div>
      </div>

      {/* ── Appareil ── */}
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#6f7885] dark:text-white/40">
        Appareil
      </h2>
      <div className="mb-5 flex items-center gap-3 rounded-2xl bg-white p-3.5 shadow-sm dark:bg-[#131b2c]">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eceef1] dark:bg-white/10">
          <Smartphone className="text-[#67717c] dark:text-white/60" size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-[#172238] dark:text-white">
            {profil.hasDevice ? "Appareil lié" : "Aucun appareil lié"}
          </p>
          <p className="truncate text-xs text-[#6f7885] dark:text-white/40">
            {profil.hasDevice
              ? "Ce téléphone est le seul autorisé pour votre compte."
              : "Le premier pointage liera automatiquement cet appareil."}
          </p>
        </div>
      </div>

      {/* ── Apparence ── */}
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#6f7885] dark:text-white/40">
        Apparence
      </h2>
      <button
        className="mb-5 flex w-full items-center gap-3 rounded-2xl bg-white p-3.5 text-left shadow-sm dark:bg-[#131b2c]"
        onClick={toggle}
        type="button"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eceef1] dark:bg-white/10">
          {theme === "dark" ? <Moon className="text-[#67717c] dark:text-white/60" size={18} /> : <Sun className="text-[#a95b16]" size={18} />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-[#172238] dark:text-white">Mode sombre</p>
          <p className="text-xs text-[#6f7885] dark:text-white/40">Pratique pour pointer de nuit en carrière.</p>
        </div>
        <div className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${theme === "dark" ? "bg-[#e8712b]" : "bg-[#d9d8d1]"}`}>
          <div
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
              theme === "dark" ? "translate-x-5" : "translate-x-0.5"
            }`}
          />
        </div>
      </button>

      {/* ── Contact DG ── */}
      {(profil.dgTelephone || profil.dgEmail) && (
        <>
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#6f7885] dark:text-white/40">
            Besoin d&apos;aide ?
          </h2>
          <div className="mb-5 space-y-2">
            {profil.dgTelephone && (
              <a
                className="flex items-center gap-3 rounded-2xl bg-white p-3.5 shadow-sm active:scale-[0.98] dark:bg-[#131b2c]"
                href={`tel:${profil.dgTelephone}`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e5f4ed] dark:bg-[#21744d]/20">
                  <Phone className="text-[#21744d] dark:text-[#5fc996]" size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#172238] dark:text-white">Appeler le DG</p>
                  <p className="truncate text-xs text-[#6f7885] dark:text-white/40">{profil.dgTelephone}</p>
                </div>
              </a>
            )}
            {profil.dgEmail && (
              <a
                className="flex items-center gap-3 rounded-2xl bg-white p-3.5 shadow-sm active:scale-[0.98] dark:bg-[#131b2c]"
                href={`mailto:${profil.dgEmail}`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef2f9] dark:bg-[#3b5998]/20">
                  <Mail className="text-[#3b5998] dark:text-[#9fb4e0]" size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#172238] dark:text-white">Écrire au DG</p>
                  <p className="truncate text-xs text-[#6f7885] dark:text-white/40">{profil.dgEmail}</p>
                </div>
              </a>
            )}
          </div>
        </>
      )}

      {/* ── Déconnexion ── */}
      <button
        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#f3c9c9] bg-[#fdf2f2] p-3.5 text-sm font-bold text-[#a33a3a] transition active:scale-[0.98] dark:border-[#a33a3a]/30 dark:bg-[#a33a3a]/10 dark:text-[#e5a0a0]"
        onClick={signOut}
        type="button"
      >
        <LogOut size={16} /> Déconnexion
      </button>

      {/* decorative truck watermark, purely visual */}
      <div className="mt-6 flex items-center justify-center gap-1.5 text-[10px] text-[#d9d8d1] dark:text-white/20">
        <Truck size={12} /> GLADIAMA SUARL — Suivi carrières
      </div>
    </main>
  );
}
