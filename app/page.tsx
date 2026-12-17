"use client";

import Link from "next/link";
import Image from "next/image";
import { Calendar, ChevronLeft, ChevronRight, FileText, MapPin, Plus, ShieldAlert, Truck, TrendingUp, User, Users, Wallet } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getDashboardMetrics, getMonthlyRevenueSeries, type DashboardMetrics } from "@/app/actions/billing";
import RevenueChart, { type RevenuePoint } from "@/components/dashboard/revenue-chart";
import { accuserAlerteAppareil, getPointageDashboard, getCurrentUserName, listCarrieres } from "@/app/actions/pointage";
import { invoiceStatusStyles } from "@/lib/invoice";
import { formatCfa } from "@/lib/format";
import { useRealtimeRotations } from "@/lib/supabase/use-realtime-rotations";

type PointageDashboard = Awaited<ReturnType<typeof getPointageDashboard>> | null;
type Carriere = Awaited<ReturnType<typeof listCarrieres>>[number];

const emptyMetrics: DashboardMetrics = {
  totalRevenue: 0, paidRevenue: 0, sentRevenue: 0, draftRevenue: 0, pendingRevenue: 0,
  paidCount: 0, pendingCount: 0, totalCount: 0, paymentRate: 0,
  monthInvoiceCount: 0, monthRevenue: 0, revenueTrendPercent: null,
  clientsCount: 0, overdueCount: 0, overdueRevenue: 0, overdueInvoices: [],
  dueSoonCount: 0, recentInvoices: [],
};

function fmtFcfa(n: number) { return n.toLocaleString("fr-FR") + " F"; }

export default function Home() {
  const [m, setM] = useState<DashboardMetrics>(emptyMetrics);
  const [revenueSeries, setRevenueSeries] = useState<RevenuePoint[]>([]);
  const [pt, setPt] = useState<PointageDashboard>(null);
  const [carrieres, setCarrieres] = useState<Carriere[]>([]);
  const [userName, setUserName] = useState("");
  const todayStr = new Date().toISOString().slice(0, 10);
  const [periode, setPeriode] = useState<"jour" | "semaine" | "mois">("jour");
  const [date, setDate] = useState(todayStr);
  const [carriere, setCarriere] = useState("");
  const [ptOk, setPtOk] = useState(true);
  const refreshTimer = useRef<ReturnType<typeof setInterval>>(undefined);

  function computeRange(p: "jour" | "semaine" | "mois", ref: string) {
    const d = new Date(ref + "T00:00:00");
    if (p === "jour") return { dateDebut: ref, dateFin: ref };
    if (p === "semaine") {
      const dow = d.getDay();
      const mon = new Date(d); mon.setDate(d.getDate() - ((dow + 6) % 7));
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      return { dateDebut: mon.toISOString().slice(0, 10), dateFin: sun.toISOString().slice(0, 10) };
    }
    const first = new Date(d.getFullYear(), d.getMonth(), 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return { dateDebut: first.toISOString().slice(0, 10), dateFin: last.toISOString().slice(0, 10) };
  }

  const loadPt = useCallback((p?: "jour" | "semaine" | "mois", dt?: string, car?: string) => {
    const pp = p ?? periode, dd = dt ?? date;
    const range = computeRange(pp, dd);
    getPointageDashboard({
      ...(pp === "jour" ? { date: dd } : { dateDebut: range.dateDebut, dateFin: range.dateFin }),
      carriereId: (car ?? carriere) || undefined,
    }).then(setPt).catch(() => setPtOk(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periode, date, carriere]);

  // Realtime — instant refresh when a pointeur records a rotation
  useRealtimeRotations(useCallback(() => {
    loadPt();
  }, [loadPt]));

  // Polling fallback (60s) for billing metrics + pointage catch-up
  useEffect(() => {
    getDashboardMetrics().then(setM);
    getMonthlyRevenueSeries(12).then(setRevenueSeries).catch(() => {});
    loadPt();
    listCarrieres().then(setCarrieres).catch(() => {});
    getCurrentUserName().then(setUserName).catch(() => {});

    refreshTimer.current = setInterval(() => {
      loadPt();
      getDashboardMetrics().then(setM);
      getMonthlyRevenueSeries(12).then(setRevenueSeries).catch(() => {});
    }, 60_000);
    return () => clearInterval(refreshTimer.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // #5 — Navigation prev/next
  function navigateDate(direction: -1 | 1) {
    const d = new Date(date + "T00:00:00");
    if (periode === "jour") d.setDate(d.getDate() + direction);
    else if (periode === "semaine") d.setDate(d.getDate() + direction * 7);
    else d.setMonth(d.getMonth() + direction);
    const newDate = d.toISOString().slice(0, 10);
    setDate(newDate);
    loadPt(periode, newDate, carriere);
  }

  const periodeLabel = periode === "jour" ? "journalier" : periode === "semaine" ? "hebdomadaire" : "mensuel";
  const today = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  const initials = userName ? userName.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase() : "AD";

  return (
    <div className="min-h-dvh bg-[#f5f4f0] pb-24 lg:pb-0">
      <main className="mx-auto max-w-[1440px] px-5 py-5 sm:px-8 lg:px-12 lg:py-10">

        {/* ══════ HEADER ══════ */}
        <header className="mb-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 lg:hidden">
              <Image alt="GLADIAMA SUARL" className="h-auto w-32 object-contain" src="/images/logo-gladiama.png" width={128} height={64} priority />
            </div>
            <div className="hidden lg:block">
              <p className="text-sm text-[#6f7885]">{today}</p>
              <h1 className="mt-1 font-[var(--font-space-grotesk)] text-3xl font-bold tracking-tight">
                {userName ? `Bonjour, ${userName.split(" ")[0]}` : "Tableau de bord"}
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <div className="hidden items-center gap-1.5 rounded-full bg-[#e5f4ed] px-3 py-1.5 text-xs font-semibold text-[#21744d] sm:flex">
                <div className="h-2 w-2 animate-pulse rounded-full bg-[#21744d]" />
                En direct
              </div>
              <div className="grid h-10 w-10 place-items-center rounded-full bg-[#e8712b] text-sm font-bold text-white">{initials}</div>
            </div>
          </div>
          <div className="mt-4 lg:hidden">
            <p className="text-sm text-[#6f7885]">{today}</p>
            <h1 className="mt-1 font-[var(--font-space-grotesk)] text-2xl font-bold">
              {userName ? `Bonjour, ${userName.split(" ")[0]}` : "Tableau de bord"}
            </h1>
          </div>
        </header>

        {/* ══════ FACTURATION KPIs ══════ */}
        <section className="mb-8">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-[#e8712b]">Facturation</p>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-[#172238] p-5 text-white shadow">
              <Wallet size={16} className="mb-3 text-[#e8712b]" />
              <p className="text-2xl font-black">{formatCfa(m.totalRevenue)}</p>
              <p className="mt-1 text-xs text-white/50">CA total · {m.paidCount} payée{m.paidCount > 1 ? "s" : ""}</p>
              {m.revenueTrendPercent !== null && (
                <p className={`mt-2 text-xs font-semibold ${m.revenueTrendPercent >= 0 ? "text-[#78c89b]" : "text-[#e8a0a0]"}`}>
                  {m.revenueTrendPercent >= 0 ? "+" : ""}{m.revenueTrendPercent}% vs mois dernier
                </p>
              )}
            </div>
            <div className="rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
              <FileText size={16} className="mb-3 text-[#e8712b]" />
              <p className="text-2xl font-black text-[#172238]">{m.monthInvoiceCount}</p>
              <p className="mt-1 text-xs text-[#6f7885]">Factures ce mois · {formatCfa(m.monthRevenue)}</p>
            </div>
            <div className="rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
              <TrendingUp size={16} className="mb-3 text-[#e8712b]" />
              <p className="text-2xl font-black text-[#172238]">{m.paymentRate}%</p>
              <p className="mt-1 text-xs text-[#6f7885]">Taux de paiement · {m.clientsCount} client{m.clientsCount > 1 ? "s" : ""}</p>
            </div>
            <div className={`rounded-2xl border p-5 ${m.overdueCount > 0 ? "border-[#f1caca] bg-[#fff8f7]" : "border-[#bfe7d2] bg-[#f5fcf8]"}`}>
              <p className={`text-2xl font-black ${m.overdueCount > 0 ? "text-[#c13a3a]" : "text-[#21744d]"}`}>
                {m.overdueCount > 0 ? formatCfa(m.overdueRevenue) : "0 F"}
              </p>
              <p className="mt-1 text-xs text-[#6f7885]">
                {m.overdueCount > 0 ? `${m.overdueCount} en retard` : "Aucun retard"} · {formatCfa(m.pendingRevenue)} en attente
              </p>
              {m.dueSoonCount > 0 && (
                <p className="mt-2 text-xs font-semibold text-[#a95b16]">{m.dueSoonCount} échéance{m.dueSoonCount > 1 ? "s" : ""} sous 7j</p>
              )}
            </div>
          </div>
        </section>

        {/* ══════ ÉVOLUTION DU CA ══════ */}
        {revenueSeries.length > 0 && revenueSeries.some((p) => p.total > 0) && (
          <section className="mb-8">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#e8712b]">Évolution du chiffre d&apos;affaires</p>
              <span className="text-xs text-[#6f7885]">12 derniers mois</span>
            </div>
            <div className="rounded-2xl border border-[#e4e3dd] bg-white p-5 shadow-sm">
              <RevenueChart data={revenueSeries} />
            </div>
          </section>
        )}

        {/* ══════ POINTAGE SECTION ══════ */}
        {ptOk && (
          <section className="mb-8">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#e8712b]">Carrières — Pointages</p>
              <Link className="flex items-center gap-1 text-xs font-semibold text-[#e8712b]" href="/suivi">
                Gérer <ChevronRight size={14} />
              </Link>
            </div>

            {/* Période + filtres + navigation ← → */}
            <div className="mb-4 flex flex-wrap items-end gap-3">
              <div className="flex gap-1 rounded-xl bg-[#eceef1] p-1">
                {(["jour", "semaine", "mois"] as const).map((p) => (
                  <button
                    className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                      periode === p ? "bg-white text-[#172238] shadow-sm" : "text-[#6f7885]"
                    }`}
                    key={p}
                    onClick={() => { setPeriode(p); loadPt(p, date, carriere); }}
                    type="button"
                  >
                    {p === "jour" ? "Jour" : p === "semaine" ? "Semaine" : "Mois"}
                  </button>
                ))}
              </div>

              {/* ← date → */}
              <div className="flex items-center gap-1">
                <button
                  className="grid h-9 w-9 place-items-center rounded-lg border border-[#d9d8d1] bg-white text-[#6f7885] transition hover:bg-[#f5f4f0] active:scale-95"
                  onClick={() => navigateDate(-1)}
                  type="button"
                >
                  <ChevronLeft size={16} />
                </button>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6f7885]" size={14} />
                  <input
                    className="rounded-xl border border-[#d9d8d1] bg-white py-2 pl-9 pr-3 text-sm font-semibold text-[#172238] outline-none focus:border-[#e8712b]"
                    onChange={(e) => { setDate(e.target.value); loadPt(periode, e.target.value, carriere); }}
                    type="date"
                    value={date}
                  />
                </div>
                <button
                  className="grid h-9 w-9 place-items-center rounded-lg border border-[#d9d8d1] bg-white text-[#6f7885] transition hover:bg-[#f5f4f0] active:scale-95"
                  onClick={() => navigateDate(1)}
                  type="button"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              {carrieres.filter((c) => c.actif).length > 1 && (
                <div className="relative">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6f7885]" size={14} />
                  <select
                    className="appearance-none rounded-xl border border-[#d9d8d1] bg-white py-2 pl-9 pr-8 text-sm font-semibold text-[#172238] outline-none focus:border-[#e8712b]"
                    onChange={(e) => { setCarriere(e.target.value); loadPt(periode, date, e.target.value); }}
                    value={carriere}
                  >
                    <option value="">Toutes carrières</option>
                    {carrieres.filter((c) => c.actif).map((c) => (
                      <option key={c.id} value={c.id}>{c.nom}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* KPI row */}
            <div className="mb-5 grid gap-3 grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl bg-gradient-to-br from-[#172238] to-[#1e3050] p-5 text-white shadow-lg col-span-2 lg:col-span-1">
                <p className="mb-1 text-[10px] font-semibold uppercase text-white/50">CA {periodeLabel}</p>
                <p className="text-2xl font-black">{pt ? fmtFcfa(pt.chiffreAffaires) : "—"}</p>
                <p className="mt-1 text-xs text-white/40">{pt?.totalChargements ?? 0} chargement{(pt?.totalChargements ?? 0) > 1 ? "s" : ""}</p>
              </div>
              <div className="rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
                <p className="mb-1 text-[10px] font-semibold uppercase text-[#6f7885]">Rotations</p>
                <p className="text-2xl font-black text-[#172238]">{pt?.totalChargements ?? 0}</p>
                <p className="mt-1 text-xs text-[#6f7885]">{pt?.parSociete.filter((s) => s.chargements > 0).length ?? 0} société{(pt?.parSociete.filter((s) => s.chargements > 0).length ?? 0) > 1 ? "s" : ""}</p>
              </div>
              <div className="rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
                <Truck size={14} className="mb-2 text-[#e8712b]" />
                <p className="text-2xl font-black text-[#172238]">{pt?.parSociete.reduce((s, x) => s + x.petits, 0) ?? 0}</p>
                <p className="mt-1 text-xs text-[#6f7885]">Petits camions</p>
              </div>
              <div className="rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
                <Truck size={14} className="mb-2 text-[#172238]" />
                <p className="text-2xl font-black text-[#172238]">{pt?.parSociete.reduce((s, x) => s + x.grands, 0) ?? 0}</p>
                <p className="mt-1 text-xs text-[#6f7885]">Grands camions</p>
              </div>
            </div>

            {/* Appareil non autorisé — un pointeur a essayé de pointer depuis un 2e téléphone */}
            {pt && pt.alertesAppareil.length > 0 && (
              <div className="mb-5 space-y-2">
                {pt.alertesAppareil.map((alerte) => (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#f3c9c9] bg-[#fdf2f2] p-4" key={alerte.id}>
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#a33a3a]/10">
                        <ShieldAlert className="text-[#a33a3a]" size={18} />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[#a33a3a]">Appareil non autorisé — {alerte.nom}</p>
                        <p className="text-xs text-[#b05a5a]">
                          Tentative le {alerte.heure}{alerte.deviceInfo ? ` depuis un appareil inhabituel` : ""}
                        </p>
                      </div>
                    </div>
                    <button
                      className="shrink-0 rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#a33a3a] shadow-sm transition hover:bg-[#fdf2f2]"
                      onClick={() => accuserAlerteAppareil(alerte.id).then(() => loadPt())}
                      type="button"
                    >
                      Marquer comme vu
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* #4 — Non facturé */}
            {pt && pt.totalNonFacturees > 0 && (
              <div className="mb-5 flex items-center justify-between rounded-2xl border border-[#f5dba8] bg-[#fff8ea] p-4">
                <div>
                  <p className="text-sm font-bold text-[#8a6118]">{fmtFcfa(pt.montantNonFacture)} non facturé</p>
                  <p className="text-xs text-[#a9801d]">{pt.totalNonFacturees} rotation{pt.totalNonFacturees > 1 ? "s" : ""} en attente de facturation</p>
                </div>
                <Link className="rounded-xl bg-[#e8712b] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#d4650f]" href="/suivi/factures">
                  Facturer
                </Link>
              </div>
            )}

            {/* Situation par société */}
            <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-[#6f7885]">Détail par société</p>
            {pt && pt.parSociete.filter((s) => s.chargements > 0).length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-8 text-center">
                <Truck className="text-[#d9d8d1]" size={28} />
                <p className="text-sm text-[#6f7885]">
                  Aucun chargement pour {periode === "jour" ? "cette date" : periode === "semaine" ? "cette semaine" : "ce mois"}.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {pt?.parSociete
                  .filter((s) => s.chargements > 0)
                  .sort((a, b) => b.montant - a.montant)
                  .map((s) => {
                    const maxM = Math.max(...(pt.parSociete.map((x) => x.montant)), 1);
                    return (
                      <div className="rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-4" key={s.societeId}>
                        <div className="mb-3 flex items-center justify-between">
                          <p className="text-sm font-bold text-[#172238]">{s.nom}</p>
                          <p className="text-sm font-black text-[#172238]">{fmtFcfa(s.montant)}</p>
                        </div>
                        {s.petits > 0 && (
                          <div className="mb-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-[#6f7885]">{s.petits} petit{s.petits > 1 ? "s" : ""} · {fmtFcfa(s.prixPetit)}/voy.</span>
                              <span className="font-semibold text-[#172238]">{fmtFcfa(s.montantPetits)}</span>
                            </div>
                            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#e4e3dd]">
                              <div className="h-full rounded-full bg-[#e8712b] transition-all duration-500" style={{ width: `${Math.max((s.montantPetits / maxM) * 100, 3)}%` }} />
                            </div>
                          </div>
                        )}
                        {s.grands > 0 && (
                          <div className="mb-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-[#6f7885]">{s.grands} grand{s.grands > 1 ? "s" : ""} · {fmtFcfa(s.prixGrand)}/voy.</span>
                              <span className="font-semibold text-[#172238]">{fmtFcfa(s.montantGrands)}</span>
                            </div>
                            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#e4e3dd]">
                              <div className="h-full rounded-full bg-[#172238] transition-all duration-500" style={{ width: `${Math.max((s.montantGrands / maxM) * 100, 3)}%` }} />
                            </div>
                          </div>
                        )}
                        <p className={`text-[10px] font-bold ${s.rotationsNonFacturees > 0 ? "text-[#a95b16]" : "text-[#21744d]"}`}>
                          {s.rotationsNonFacturees > 0 ? `${s.rotationsNonFacturees} non facturée${s.rotationsNonFacturees > 1 ? "s" : ""}` : "✓ Tout facturé"}
                        </p>
                      </div>
                    );
                  })}
              </div>
            )}

            {/* #3 — Activité pointeurs + #6 — Top camions */}
            {pt && (pt.activitePointeurs.length > 0 || pt.topCamions.length > 0) && (
              <div className="mt-5 grid gap-4 lg:grid-cols-2">
                {/* Pointeurs actifs */}
                {pt.activitePointeurs.length > 0 && (
                  <div>
                    <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-[#6f7885]">Pointeurs actifs</p>
                    <div className="overflow-hidden rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7]">
                      <ul className="divide-y divide-[#e4e3dd]">
                        {pt.activitePointeurs.map((p) => (
                          <li className="flex items-center gap-3 px-4 py-3" key={p.nom}>
                            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#e8712b]/10">
                              <User size={14} className="text-[#e8712b]" />
                            </div>
                            <span className="flex-1 text-sm font-semibold text-[#172238]">{p.nom}</span>
                            <span className="rounded-full bg-[#eceef1] px-2.5 py-1 text-xs font-bold text-[#172238]">{p.rotations}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {/* Top camions */}
                {pt.topCamions.length > 0 && (
                  <div>
                    <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-[#6f7885]">Top camions</p>
                    <div className="overflow-hidden rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7]">
                      <ul className="divide-y divide-[#e4e3dd]">
                        {pt.topCamions.map((c, i) => (
                          <li className="flex items-center gap-3 px-4 py-3" key={c.matricule}>
                            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#f5f4f0] text-xs font-black text-[#172238]">
                              {i + 1}
                            </span>
                            <div className="flex-1">
                              <span className="text-sm font-semibold text-[#172238]">{c.matricule}</span>
                              <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                c.type === "PETIT" ? "bg-[#fff1df] text-[#a95b16]" : "bg-[#eceef1] text-[#67717c]"
                              }`}>{c.type === "PETIT" ? "Petit" : "Grand"}</span>
                            </div>
                            <span className="rounded-full bg-[#eceef1] px-2.5 py-1 text-xs font-bold text-[#172238]">{c.rotations}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Dernières rotations (live feed) */}
            {pt && pt.dernieresRotations.length > 0 && (
              <div className="mt-5">
                <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-[#6f7885]">Dernières rotations</p>
                <div className="overflow-hidden rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7]">
                  <ul className="divide-y divide-[#e4e3dd]">
                    {pt.dernieresRotations.map((r) => (
                      <li className="flex items-center gap-3 px-4 py-3" key={r.id}>
                        <Truck className="shrink-0 text-[#e8712b]" size={15} />
                        <div className="min-w-0 flex-1">
                          <span className="text-sm font-semibold text-[#172238]">{r.matricule}</span>
                          <span className="ml-2 text-xs text-[#6f7885]">{r.societeNom} · {r.carriereNom}</span>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-xs font-semibold text-[#172238]">{r.heure}</p>
                          <p className="text-[10px] text-[#6f7885]">{r.pointeurNom}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ══════ FACTURES RÉCENTES ══════ */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#e8712b]">Dernières factures</p>
            <Link className="flex items-center gap-1 text-xs font-semibold text-[#e8712b]" href="/invoices">
              Voir tout <ChevronRight size={14} />
            </Link>
          </div>
          {m.recentInvoices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#d9d8d1] bg-[#fbfaf7] p-8 text-center text-sm text-[#6f7885]">
              Aucune facture enregistrée.
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7]">
              {m.recentInvoices.map((inv) => (
                <Link
                  className="flex items-center justify-between gap-3 border-b border-[#e4e3dd] px-4 py-3.5 last:border-0 transition hover:bg-white"
                  href={`/invoices/${inv.id}`}
                  key={inv.id}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#172238]">{inv.number} <span className="font-normal text-[#6f7885]">· {inv.client}</span></p>
                    <p className="text-xs text-[#6f7885]">{inv.date}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-[#172238]">{formatCfa(inv.totalTtc)}</p>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${invoiceStatusStyles[inv.status]}`}>{inv.status}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

      </main>
      <Link aria-label="Créer une nouvelle facture" className="fixed right-5 bottom-[calc(5rem+env(safe-area-inset-bottom))] grid h-14 w-14 place-items-center rounded-full bg-[#e8712b] text-white shadow-[0_12px_30px_rgba(232,113,43,0.35)] transition-transform hover:scale-105 lg:bottom-10 lg:right-10" href="/invoices/new"><Plus size={25} /></Link>
    </div>
  );
}
