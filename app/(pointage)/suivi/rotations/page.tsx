"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Filter, RefreshCw,
  Truck, XCircle,
} from "lucide-react";
import {
  annulerRotation, contesterRotation, listRotations, listSocietes,
  revaliderRotation,
} from "@/app/actions/pointage";
import BackLink from "@/components/layout/back-link";

type RotationItem = Awaited<ReturnType<typeof listRotations>>["rotations"][number];
type Societe = Awaited<ReturnType<typeof listSocietes>>[number];

const statutIcon: Record<RotationItem["statut"], typeof CheckCircle2> = {
  VALIDE: CheckCircle2,
  CONTESTE: AlertTriangle,
  ANNULE: XCircle,
};
const statutColor: Record<RotationItem["statut"], string> = {
  VALIDE: "text-[#21744d]",
  CONTESTE: "text-[#a95b16]",
  ANNULE: "text-[#a33a3a]",
};
const statutBg: Record<RotationItem["statut"], string> = {
  VALIDE: "bg-[#e5f4ed] text-[#21744d]",
  CONTESTE: "bg-[#fff1df] text-[#a95b16]",
  ANNULE: "bg-[#fdf2f2] text-[#a33a3a]",
};
const statutLabel: Record<RotationItem["statut"], string> = {
  VALIDE: "Validée",
  CONTESTE: "Contestée",
  ANNULE: "Annulée",
};

const inputClass = "w-full rounded-lg border border-[#d9d8d1] bg-white px-3 py-2 text-sm outline-none focus:border-[#e8712b]";

export default function RotationsPage() {
  const [rotations, setRotations] = useState<RotationItem[]>([]);
  const [societes, setSocietes] = useState<Societe[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  // Filters
  const [societeId, setSocieteId] = useState("");
  const [statut, setStatut] = useState("");
  const [dateDebut, setDateDebut] = useState("");
  const [dateFin, setDateFin] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  // Contestation modal
  const [modalRotation, setModalRotation] = useState<RotationItem | null>(null);
  const [modalAction, setModalAction] = useState<"contester" | "annuler">("contester");
  const [motif, setMotif] = useState("");
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState("");

  const pageSize = 30;

  function load(p?: number) {
    setLoading(true);
    const params: Parameters<typeof listRotations>[0] = {
      page: p ?? page,
      pageSize,
      societeId: societeId || undefined,
      statut: (statut as "VALIDE" | "CONTESTE" | "ANNULE") || undefined,
      dateDebut: dateDebut || undefined,
      dateFin: dateFin || undefined,
    };
    listRotations(params)
      .then((res) => { setRotations(res.rotations); setTotal(res.total); })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    listSocietes().then(setSocietes);
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function applyFilters() { setPage(1); load(1); }

  function goPage(p: number) { setPage(p); load(p); }

  function openModal(rotation: RotationItem, action: "contester" | "annuler") {
    setModalRotation(rotation);
    setModalAction(action);
    setMotif("");
    setModalError("");
  }

  async function handleModalSubmit() {
    if (!modalRotation || !motif.trim()) { setModalError("Motif requis."); return; }
    setModalLoading(true);
    setModalError("");
    try {
      if (modalAction === "contester") await contesterRotation(modalRotation.id, motif);
      else await annulerRotation(modalRotation.id, motif);
      setModalRotation(null);
      load();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setModalLoading(false);
    }
  }

  async function handleRevalider(id: string) {
    await revaliderRotation(id);
    load();
  }

  const totalPages = Math.ceil(total / pageSize);

  function formatDate(iso: string) {
    const d = new Date(iso);
    return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" });
  }
  function formatTime(iso: string) {
    const d = new Date(iso);
    return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  }

  return (
    <main className="min-h-dvh bg-[#f5f4f0] px-4 py-5 sm:px-8 lg:px-12 lg:py-10">
      <BackLink className="mb-4" href="/suivi" />
      <div className="mb-6 flex items-start justify-between">
        <div>
          <h1 className="font-[var(--font-space-grotesk)] text-2xl font-bold tracking-tight text-[#172238] sm:text-3xl">
            Rotations
          </h1>
          <p className="mt-1 text-sm text-[#6f7885]">{total} rotation{total > 1 ? "s" : ""}</p>
        </div>
        <div className="flex gap-2">
          <button
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#d9d8d1] bg-white px-3 text-xs font-semibold text-[#6f7885] transition hover:bg-[#f5f4f0]"
            onClick={() => setShowFilters(!showFilters)}
            type="button"
          >
            <Filter size={14} /> Filtres
          </button>
          <button
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#d9d8d1] bg-white text-[#6f7885] transition hover:bg-[#f5f4f0]"
            onClick={() => load()}
            type="button"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* ── Filters ── */}
      {showFilters && (
        <div className="mb-6 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Société</span>
              <select className={inputClass} onChange={(e) => setSocieteId(e.target.value)} value={societeId}>
                <option value="">Toutes</option>
                {societes.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Statut</span>
              <select className={inputClass} onChange={(e) => setStatut(e.target.value)} value={statut}>
                <option value="">Tous</option>
                <option value="VALIDE">Validée</option>
                <option value="CONTESTE">Contestée</option>
                <option value="ANNULE">Annulée</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Du</span>
              <input className={inputClass} onChange={(e) => setDateDebut(e.target.value)} type="date" value={dateDebut} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Au</span>
              <input className={inputClass} onChange={(e) => setDateFin(e.target.value)} type="date" value={dateFin} />
            </label>
            <button
              className="rounded-xl bg-[#e8712b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d86322]"
              onClick={applyFilters}
              type="button"
            >
              Appliquer
            </button>
          </div>
        </div>
      )}

      {/* ── Table ── */}
      {loading ? (
        <div className="flex justify-center py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#e4e3dd] border-t-[#e8712b]" />
        </div>
      ) : rotations.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-10 text-center">
          <Truck className="text-[#d9d8d1]" size={28} />
          <p className="text-sm text-[#6f7885]">Aucune rotation trouvée.</p>
        </div>
      ) : (
        <>
          {/* Mobile cards */}
          <div className="space-y-2 lg:hidden">
            {rotations.map((r) => {
              const Icon = statutIcon[r.statut];
              return (
                <div className="rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-3.5" key={r.id}>
                  <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Truck size={14} className="text-[#e8712b]" />
                      <span className="text-sm font-bold text-[#172238]">{r.matricule}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        r.type === "PETIT" ? "bg-[#fff1df] text-[#a95b16]" : "bg-[#eceef1] text-[#67717c]"
                      }`}>
                        {r.type === "PETIT" ? "P" : "G"}
                      </span>
                    </div>
                    <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${statutBg[r.statut]}`}>
                      <Icon size={11} /> {statutLabel[r.statut]}
                    </span>
                  </div>
                  <div className="mb-2 text-xs text-[#6f7885]">
                    {r.societeNom} · {r.pointeurNom} · {formatDate(r.date)} {formatTime(r.date)}
                  </div>
                  {r.motifContestation && (
                    <p className="mb-2 rounded-lg bg-[#fff8ea] p-2 text-xs text-[#8a6118]">
                      Motif : {r.motifContestation}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {r.statut === "VALIDE" && (
                      <>
                        <button
                          className="rounded-lg border border-[#f5dba8] bg-[#fff8ea] px-3 py-1.5 text-[11px] font-semibold text-[#a95b16]"
                          onClick={() => openModal(r, "contester")}
                          type="button"
                        >
                          Contester
                        </button>
                        <button
                          className="rounded-lg border border-[#f3c9c9] bg-[#fdf2f2] px-3 py-1.5 text-[11px] font-semibold text-[#a33a3a]"
                          onClick={() => openModal(r, "annuler")}
                          type="button"
                        >
                          Annuler
                        </button>
                      </>
                    )}
                    {(r.statut === "CONTESTE" || r.statut === "ANNULE") && (
                      <button
                        className="rounded-lg border border-[#bfe7d2] bg-[#f1fbf5] px-3 py-1.5 text-[11px] font-semibold text-[#21744d]"
                        onClick={() => handleRevalider(r.id)}
                        type="button"
                      >
                        Revalider
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] lg:block">
            <table className="w-full text-sm">
              <thead className="bg-white/60 text-left text-xs font-semibold uppercase tracking-wide text-[#6f7885]">
                <tr>
                  <th className="px-4 py-3">Camion</th>
                  <th className="px-4 py-3">Société</th>
                  <th className="px-4 py-3">Pointeur</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3">Motif</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e3dd]">
                {rotations.map((r) => {
                  const Icon = statutIcon[r.statut];
                  return (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-[#172238]">{r.matricule}</span>
                        <span className={`ml-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          r.type === "PETIT" ? "bg-[#fff1df] text-[#a95b16]" : "bg-[#eceef1] text-[#67717c]"
                        }`}>
                          {r.type === "PETIT" ? "P" : "G"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#6f7885]">{r.societeNom}</td>
                      <td className="px-4 py-3 text-[#6f7885]">{r.pointeurNom}</td>
                      <td className="px-4 py-3 text-[#6f7885]">{formatDate(r.date)} {formatTime(r.date)}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${statutBg[r.statut]}`}>
                          <Icon size={12} /> {statutLabel[r.statut]}
                        </span>
                      </td>
                      <td className="max-w-[200px] truncate px-4 py-3 text-xs text-[#8a6118]">{r.motifContestation ?? "—"}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1.5">
                          {r.statut === "VALIDE" && (
                            <>
                              <button
                                className="rounded-lg border border-[#f5dba8] bg-[#fff8ea] px-2.5 py-1 text-[11px] font-semibold text-[#a95b16] hover:bg-[#fff1df]"
                                onClick={() => openModal(r, "contester")}
                                type="button"
                              >
                                Contester
                              </button>
                              <button
                                className="rounded-lg border border-[#f3c9c9] bg-[#fdf2f2] px-2.5 py-1 text-[11px] font-semibold text-[#a33a3a] hover:bg-[#fce8e8]"
                                onClick={() => openModal(r, "annuler")}
                                type="button"
                              >
                                Annuler
                              </button>
                            </>
                          )}
                          {(r.statut === "CONTESTE" || r.statut === "ANNULE") && (
                            <button
                              className="rounded-lg border border-[#bfe7d2] bg-[#f1fbf5] px-2.5 py-1 text-[11px] font-semibold text-[#21744d] hover:bg-[#e5f4ed]"
                              onClick={() => handleRevalider(r.id)}
                              type="button"
                            >
                              Revalider
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                className="grid h-9 w-9 place-items-center rounded-lg border border-[#d9d8d1] bg-white text-[#6f7885] disabled:opacity-40"
                disabled={page <= 1}
                onClick={() => goPage(page - 1)}
                type="button"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm text-[#6f7885]">
                Page {page} / {totalPages}
              </span>
              <button
                className="grid h-9 w-9 place-items-center rounded-lg border border-[#d9d8d1] bg-white text-[#6f7885] disabled:opacity-40"
                disabled={page >= totalPages}
                onClick={() => goPage(page + 1)}
                type="button"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </>
      )}

      {/* ══════════ CONTESTATION MODAL ══════════ */}
      {modalRotation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setModalRotation(null)}>
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="mb-1 text-lg font-bold text-[#172238]">
              {modalAction === "contester" ? "Contester" : "Annuler"} la rotation
            </h2>
            <p className="mb-4 text-sm text-[#6f7885]">
              {modalRotation.matricule} — {modalRotation.pointeurNom} — {formatDate(modalRotation.date)} {formatTime(modalRotation.date)}
            </p>

            <label className="mb-1 block text-xs font-semibold text-[#6f7885]">Motif</label>
            <textarea
              autoFocus
              className="mb-3 w-full rounded-xl border border-[#d9d8d1] bg-white p-3 text-sm outline-none focus:border-[#e8712b]"
              onChange={(e) => setMotif(e.target.value)}
              placeholder="Expliquez la raison…"
              rows={3}
              value={motif}
            />

            {modalError && <p className="mb-3 text-sm text-[#a33a3a]">{modalError}</p>}

            <div className="flex justify-end gap-2">
              <button
                className="rounded-xl border border-[#d9d8d1] px-4 py-2 text-sm font-semibold text-[#6f7885] hover:bg-[#f5f4f0]"
                onClick={() => setModalRotation(null)}
                type="button"
              >
                Annuler
              </button>
              <button
                className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
                  modalAction === "contester" ? "bg-[#a95b16] hover:bg-[#8a4a12]" : "bg-[#a33a3a] hover:bg-[#8c2f2f]"
                }`}
                disabled={modalLoading || !motif.trim()}
                onClick={handleModalSubmit}
                type="button"
              >
                {modalLoading ? "En cours…" : modalAction === "contester" ? "Contester" : "Annuler la rotation"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
