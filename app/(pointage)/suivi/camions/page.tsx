"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { createCamion, listCamions, listSocietes, setCamionActive } from "@/app/actions/pointage";
import BackLink from "@/components/layout/back-link";

type Camion = Awaited<ReturnType<typeof listCamions>>[number];
type Societe = Awaited<ReturnType<typeof listSocietes>>[number];

const inputClass = "w-full rounded-lg border border-[#d9d8d1] bg-white px-3 py-2 text-sm outline-none focus:border-[#e8712b]";

export default function CamionsPage() {
  const [camions, setCamions] = useState<Camion[]>([]);
  const [societes, setSocietes] = useState<Societe[]>([]);
  const [filtreSociete, setFiltreSociete] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [matricule, setMatricule] = useState("");
  const [type, setType] = useState<"PETIT" | "GRAND">("PETIT");
  const [societeId, setSocieteId] = useState("");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  function reload() {
    listCamions().then(setCamions);
    listSocietes().then(setSocietes);
  }

  useEffect(reload, []);

  const camionsFiltres = filtreSociete ? camions.filter((camion) => camion.societeId === filtreSociete) : camions;

  async function handleCreate() {
    if (!matricule.trim() || !societeId || creating) return;
    setCreating(true);
    setError("");
    try {
      await createCamion({ matricule: matricule.trim().toUpperCase(), type, societeId });
      setMatricule("");
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <main className="min-h-dvh bg-[#f5f4f0] px-4 py-5 sm:px-8 lg:px-12 lg:py-10">
      <BackLink className="mb-4" href="/suivi" />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[var(--font-space-grotesk)] text-2xl font-bold tracking-tight text-[#172238] sm:text-3xl">Camions</h1>
        <button
          className="inline-flex items-center gap-2 rounded-xl bg-[#e8712b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d86322]"
          onClick={() => setShowForm(!showForm)}
          type="button"
        >
          <Plus size={17} /> Nouveau camion
        </button>
      </div>

      {showForm && (
        <div className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Matricule</span>
            <input className={inputClass} onChange={(event) => setMatricule(event.target.value)} placeholder="AB123CD" value={matricule} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Type</span>
            <select className={inputClass} onChange={(event) => setType(event.target.value as "PETIT" | "GRAND")} value={type}>
              <option value="PETIT">Petit</option>
              <option value="GRAND">Grand</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Société</span>
            <select className={inputClass} onChange={(event) => setSocieteId(event.target.value)} value={societeId}>
              <option value="">Sélectionner…</option>
              {societes.map((societe) => (
                <option key={societe.id} value={societe.id}>{societe.nom}</option>
              ))}
            </select>
          </label>
          <button className="rounded-xl bg-[#172238] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={creating} onClick={handleCreate} type="button">
            Créer
          </button>
          {error && <p className="text-sm text-[#a33a3a]">{error}</p>}
        </div>
      )}

      <div className="mb-4">
        <select className={`${inputClass} max-w-xs`} onChange={(event) => setFiltreSociete(event.target.value)} value={filtreSociete}>
          <option value="">Toutes les sociétés</option>
          {societes.map((societe) => (
            <option key={societe.id} value={societe.id}>{societe.nom}</option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7]">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-white/60 text-left text-xs font-semibold uppercase tracking-wide text-[#6f7885]">
            <tr>
              <th className="px-4 py-3">Matricule</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Société</th>
              <th className="px-4 py-3">Actif</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e4e3dd]">
            {camionsFiltres.map((camion) => (
              <tr key={camion.id}>
                <td className="px-4 py-3 font-semibold text-[#172238]">{camion.matricule}</td>
                <td className="px-4 py-3">{camion.type === "PETIT" ? "Petit" : "Grand"}</td>
                <td className="px-4 py-3">{camion.societeNom}</td>
                <td className="px-4 py-3">
                  <input checked={camion.actif} onChange={(event) => setCamionActive(camion.id, event.target.checked).then(reload)} type="checkbox" className="h-4 w-4 accent-[#e8712b]" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {camionsFiltres.length === 0 && <p className="p-6 text-center text-sm text-[#6f7885]">Aucun camion.</p>}
      </div>
    </main>
  );
}
