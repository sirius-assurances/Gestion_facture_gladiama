"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Clock, RefreshCw, Truck, XCircle, AlertTriangle } from "lucide-react";
import { getMesRotationsPeriode } from "@/app/actions/pointage";

type PeriodeData = Awaited<ReturnType<typeof getMesRotationsPeriode>>;
type Rotation = PeriodeData["rotations"][number];

const statutIcon: Record<Rotation["statut"], typeof CheckCircle2> = {
  VALIDE: CheckCircle2,
  CONTESTE: AlertTriangle,
  ANNULE: XCircle,
};
const statutColor: Record<Rotation["statut"], string> = {
  VALIDE: "text-[#21744d]",
  CONTESTE: "text-[#a95b16]",
  ANNULE: "text-[#a33a3a]",
};
const statutLabel: Record<Rotation["statut"], string> = {
  VALIDE: "Validée",
  CONTESTE: "Contestée",
  ANNULE: "Annulée",
};

function getWeekRange(ref: Date) {
  const d = new Date(ref);
  const dow = d.getDay();
  const mon = new Date(d);
  mon.setDate(d.getDate() - ((dow + 6) % 7));
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return { debut: formatISO(mon), fin: formatISO(sun) };
}

function getMonthRange(ref: Date) {
  const first = new Date(ref.getFullYear(), ref.getMonth(), 1);
  const last = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
  return { debut: formatISO(first), fin: formatISO(last) };
}

function formatISO(d: Date) { return d.toISOString().slice(0, 10); }

function formatLabel(d: Date) {
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

export default function HistoriquePage() {
  const [periode, setPeriode] = useState<"semaine" | "mois">("semaine");
  const [refDate, setRefDate] = useState(new Date());
  const [data, setData] = useState<PeriodeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  function load(p?: "semaine" | "mois", ref?: Date) {
    const pp = p ?? periode;
    const rr = ref ?? refDate;
    const range = pp === "semaine" ? getWeekRange(rr) : getMonthRange(rr);
    setLoading(true);
    getMesRotationsPeriode({ dateDebut: range.debut, dateFin: range.fin })
      .then(setData)
      .finally(() => { setLoading(false); setRefreshing(false); });
  }

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function navigate(direction: -1 | 1) {
    const d = new Date(refDate);
    if (periode === "semaine") d.setDate(d.getDate() + direction * 7);
    else d.setMonth(d.getMonth() + direction);
    setRefDate(d);
    load(periode, d);
  }

  function changePeriode(p: "semaine" | "mois") {
    setPeriode(p);
    load(p, refDate);
  }

  const range = periode === "semaine" ? getWeekRange(refDate) : getMonthRange(refDate);
  const rangeLabel = `${formatLabel(new Date(range.debut + "T12:00:00"))} — ${formatLabel(new Date(range.fin + "T12:00:00"))}`;

  // Chart bar max
  const maxDay = data ? Math.max(...data.parJour.map((d) => d.total), 1) : 1;

  // Résumé par société
  const parSociete = new Map<string, { nom: string; petits: number; grands: number; total: number }>();
  for (const r of data?.rotations ?? []) {
    const s = parSociete.get(r.societeNom) ?? { nom: r.societeNom, petits: 0, grands: 0, total: 0 };
    if (r.type === "PETIT") s.petits++;
    else s.grands++;
    s.total++;
    parSociete.set(r.societeNom, s);
  }
  const societes = [...parSociete.values()].sort((a, b) => b.total - a.total);

  return (
    <main className="px-4 pb-4 pt-5 sm:px-8">
      {/* ── Header ── */}
      <div className="mb-4 flex items-start justify-between">
        <div>
          <h1 className="text-lg font-bold text-[#172238]">Mes rotations</h1>
          <p className="text-[11px] text-[#6f7885]">{rangeLabel}</p>
        </div>
        <button
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#6f7885] shadow-sm transition active:scale-95 disabled:opacity-50"
          disabled={refreshing}
          onClick={() => { setRefreshing(true); load(); }}
          title="Actualiser"
          type="button"
        >
          <RefreshCw className={refreshing ? "animate-spin" : ""} size={16} />
        </button>
      </div>

      {/* ── Période toggle + navigation ── */}
      <div className="mb-4 flex items-center gap-2">
        <div className="flex gap-1 rounded-xl bg-[#eceef1] p-1">
          {(["semaine", "mois"] as const).map((p) => (
            <button
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                periode === p ? "bg-white text-[#172238] shadow-sm" : "text-[#6f7885]"
              }`}
              key={p}
              onClick={() => changePeriode(p)}
              type="button"
            >
              {p === "semaine" ? "Semaine" : "Mois"}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button
            className="grid h-8 w-8 place-items-center rounded-lg border border-[#d9d8d1] bg-white text-[#6f7885] active:scale-95"
            onClick={() => navigate(-1)}
            type="button"
          >
            <ChevronLeft size={15} />
          </button>
          <button
            className="grid h-8 w-8 place-items-center rounded-lg border border-[#d9d8d1] bg-white text-[#6f7885] active:scale-95"
            onClick={() => navigate(1)}
            type="button"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#e4e3dd] border-t-[#e8712b]" />
          <p className="text-sm text-[#6f7885]">Chargement…</p>
        </div>
      ) : !data || data.total === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-10 text-center">
          <Truck className="text-[#d9d8d1]" size={32} />
          <p className="text-sm font-semibold text-[#6f7885]">Aucune rotation sur cette période</p>
        </div>
      ) : (
        <>
          {/* ── Stats cards ── */}
          <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-xl bg-white p-2.5 text-center shadow-sm sm:p-3">
              <p className="text-lg font-bold text-[#172238] sm:text-xl">{data.total}</p>
              <p className="text-[9px] font-semibold text-[#6f7885] sm:text-[10px]">Total</p>
            </div>
            <div className="rounded-xl bg-[#f1fbf5] p-2.5 text-center shadow-sm sm:p-3">
              <p className="text-lg font-bold text-[#21744d] sm:text-xl">{data.valides}</p>
              <p className="text-[9px] font-semibold text-[#21744d] sm:text-[10px]">Validées</p>
            </div>
            <div className="rounded-xl bg-white p-2.5 text-center shadow-sm sm:p-3">
              <p className="text-lg font-bold text-[#172238] sm:text-xl">{data.total - data.valides}</p>
              <p className="text-[9px] font-semibold text-[#6f7885] sm:text-[10px]">Autres</p>
            </div>
          </div>

          {/* ── Activity chart ── */}
          <div className="mb-5 rounded-2xl border border-[#e4e3dd] bg-white p-4 shadow-sm">
            <p className="mb-3 text-xs font-bold uppercase tracking-wide text-[#6f7885]">Activité</p>
            <div className="flex items-end gap-1" style={{ height: 80 }}>
              {data.parJour.map((day) => {
                const h = Math.max((day.total / maxDay) * 100, 6);
                const dateObj = new Date(day.date + "T12:00:00");
                const label = dateObj.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
                return (
                  <div className="group relative flex flex-1 flex-col items-center justify-end" key={day.date} style={{ height: "100%" }}>
                    <div className="absolute -top-5 hidden rounded bg-[#172238] px-1.5 py-0.5 text-[9px] font-bold text-white group-hover:block">
                      {day.total}
                    </div>
                    <div
                      className="w-full max-w-[24px] rounded-t-md bg-[#e8712b] transition-all"
                      style={{ height: `${h}%` }}
                    />
                    <p className="mt-1 text-[8px] text-[#6f7885]">
                      {dateObj.toLocaleDateString("fr-FR", { day: "numeric" })}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex items-center gap-3 text-[10px] text-[#6f7885]">
              <span className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-sm bg-[#e8712b]" /> Petits: {data.petits}
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-sm bg-[#172238]" /> Grands: {data.grands}
              </span>
            </div>
          </div>

          {/* ── Résumé par société ── */}
          {societes.length > 0 && (
            <div className="mb-5 space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-[#6f7885]">Par société</h2>
              {societes.map((s) => (
                <div className="flex items-center gap-3 rounded-xl bg-white p-3.5 shadow-sm" key={s.nom}>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e8712b]/10">
                    <Truck className="text-[#e8712b]" size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#172238]">{s.nom}</p>
                    <p className="text-xs text-[#6f7885]">
                      {s.petits > 0 && <span>{s.petits} petit{s.petits > 1 ? "s" : ""}</span>}
                      {s.petits > 0 && s.grands > 0 && <span> · </span>}
                      {s.grands > 0 && <span>{s.grands} grand{s.grands > 1 ? "s" : ""}</span>}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-black text-[#172238]">{s.total}</p>
                    <p className="text-[10px] text-[#6f7885]">rotation{s.total > 1 ? "s" : ""}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── Liste détaillée ── */}
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#6f7885]">Détail des rotations</h2>
          <ul className="space-y-2">
            {data.rotations.map((rotation, idx) => {
              const Icon = statutIcon[rotation.statut];
              return (
                <li
                  className="flex items-center gap-3 rounded-2xl bg-white p-3.5 shadow-sm sm:p-4"
                  key={rotation.id}
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f5f4f0] text-xs font-bold text-[#172238] sm:h-10 sm:w-10 sm:text-sm">
                    {data.rotations.length - idx}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-[#172238]">{rotation.matricule}</span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        rotation.type === "PETIT" ? "bg-[#fff1df] text-[#a95b16]" : "bg-[#eceef1] text-[#67717c]"
                      }`}>
                        {rotation.type === "PETIT" ? "Petit" : "Grand"}
                      </span>
                    </div>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#6f7885] sm:text-xs">
                      <Clock size={10} className="shrink-0" />
                      {rotation.date} {rotation.heure} — {rotation.societeNom}
                    </p>
                    {rotation.motifContestation && (
                      <p className="mt-1 rounded-md bg-[#fff8ea] px-2 py-1 text-[11px] text-[#8a6118]">
                        {rotation.motifContestation}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-center gap-0.5">
                    <Icon className={statutColor[rotation.statut]} size={20} />
                    <span className={`text-[9px] font-bold ${statutColor[rotation.statut]}`}>
                      {statutLabel[rotation.statut]}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </main>
  );
}
