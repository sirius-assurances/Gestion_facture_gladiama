"use client";

import { useEffect, useState } from "react";
import { Plus, RotateCcw } from "lucide-react";
import { createPointeur, listCarrieres, listPointeurs, reinitialiserAppareilPointeur, setPointeurActive } from "@/app/actions/pointage";
import BackLink from "@/components/layout/back-link";

type Pointeur = Awaited<ReturnType<typeof listPointeurs>>[number];
type Carriere = Awaited<ReturnType<typeof listCarrieres>>[number];

const inputClass = "w-full rounded-lg border border-[#d9d8d1] bg-white px-3 py-2 text-sm outline-none focus:border-[#e8712b]";

export default function PointeursPage() {
  const [pointeurs, setPointeurs] = useState<Pointeur[]>([]);
  const [carrieres, setCarrieres] = useState<Carriere[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [nom, setNom] = useState("");
  const [prenom, setPrenom] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"POINTEUR" | "DG">("POINTEUR");
  const [carriereId, setCarriereId] = useState("");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  function reload() {
    listPointeurs().then(setPointeurs);
    listCarrieres().then(setCarrieres);
  }

  useEffect(reload, []);

  async function handleCreate() {
    if (!nom.trim() || !prenom.trim() || !email.trim() || creating) return;
    setCreating(true);
    setError("");
    try {
      await createPointeur({ nom: nom.trim(), prenom: prenom.trim(), email: email.trim(), role, carriereId: carriereId || undefined });
      setNom("");
      setPrenom("");
      setEmail("");
      setShowForm(false);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setCreating(false);
    }
  }

  async function handleReset(id: string) {
    if (!confirm("Réinitialiser l'appareil de ce pointeur ? Le prochain pointage se liera automatiquement à son nouveau téléphone.")) return;
    await reinitialiserAppareilPointeur(id);
    reload();
  }

  return (
    <main className="min-h-dvh bg-[#f5f4f0] px-4 py-5 sm:px-8 lg:px-12 lg:py-10">
      <BackLink className="mb-4" href="/suivi" />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[var(--font-space-grotesk)] text-2xl font-bold tracking-tight text-[#172238] sm:text-3xl">Pointeurs</h1>
        <button className="inline-flex items-center gap-2 rounded-xl bg-[#e8712b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d86322]" onClick={() => setShowForm(!showForm)} type="button">
          <Plus size={17} /> Nouveau pointeur
        </button>
      </div>

      <p className="mb-6 rounded-xl border border-[#f5d59d] bg-[#fffaf1] p-4 text-sm text-[#a95b16]">
        Un pointeur doit déjà avoir un accès de connexion avant d&apos;être ajouté ici — c&apos;est l&apos;email de
        connexion qui le lie à son profil. Sans compte existant, créez-le d&apos;abord dans{" "}
        <a className="underline" href="/suivi/utilisateurs">Suivi &gt; Utilisateurs</a>, avec le même email.
      </p>

      {showForm && (
        <div className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Prénom</span>
            <input className={inputClass} onChange={(event) => setPrenom(event.target.value)} value={prenom} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Nom</span>
            <input className={inputClass} onChange={(event) => setNom(event.target.value)} value={nom} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Email de connexion</span>
            <input className={inputClass} onChange={(event) => setEmail(event.target.value)} type="email" value={email} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Rôle</span>
            <select className={inputClass} onChange={(event) => setRole(event.target.value as "POINTEUR" | "DG")} value={role}>
              <option value="POINTEUR">Pointeur</option>
              <option value="DG">DG</option>
            </select>
          </label>
          {role === "POINTEUR" && (
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Carrière affectée</span>
              <select className={inputClass} onChange={(event) => setCarriereId(event.target.value)} value={carriereId}>
                <option value="">Toutes (non recommandé)</option>
                {carrieres.map((carriere) => (
                  <option key={carriere.id} value={carriere.id}>{carriere.nom}</option>
                ))}
              </select>
            </label>
          )}
          <button className="rounded-xl bg-[#172238] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={creating} onClick={handleCreate} type="button">
            Créer
          </button>
          {error && <p className="w-full text-sm text-[#a33a3a]">{error}</p>}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7]">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-white/60 text-left text-xs font-semibold uppercase tracking-wide text-[#6f7885]">
            <tr>
              <th className="px-4 py-3">Nom</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Rôle</th>
              <th className="px-4 py-3">Carrière</th>
              <th className="px-4 py-3">Appareil</th>
              <th className="px-4 py-3">Actif</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e4e3dd]">
            {pointeurs.map((pointeur) => (
              <tr key={pointeur.id}>
                <td className="px-4 py-3 font-semibold text-[#172238]">{pointeur.prenom} {pointeur.nom}</td>
                <td className="px-4 py-3 text-[#6f7885]">{pointeur.email}</td>
                <td className="px-4 py-3">{pointeur.role === "DG" ? "DG" : "Pointeur"}</td>
                <td className="px-4 py-3 text-[#6f7885]">{pointeur.carriereNom ?? "Toutes"}</td>
                <td className="px-4 py-3">
                  {pointeur.hasDevice ? (
                    <span className="rounded-full bg-[#e5f4ed] px-2.5 py-1 text-xs font-semibold text-[#21744d]">Lié</span>
                  ) : (
                    <span className="rounded-full bg-[#eceef1] px-2.5 py-1 text-xs font-semibold text-[#67717c]">Non lié</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <input checked={pointeur.actif} onChange={(event) => setPointeurActive(pointeur.id, event.target.checked).then(reload)} type="checkbox" className="h-4 w-4 accent-[#e8712b]" />
                </td>
                <td className="px-4 py-3">
                  {pointeur.hasDevice && (
                    <button className="inline-flex items-center gap-1.5 rounded-lg border border-[#e4e3dd] px-3 py-1.5 text-xs font-semibold text-[#172238] hover:border-[#d9d8d1]" onClick={() => handleReset(pointeur.id)} type="button">
                      <RotateCcw size={13} /> Réinitialiser appareil
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {pointeurs.length === 0 && <p className="p-6 text-center text-sm text-[#6f7885]">Aucun pointeur.</p>}
      </div>
    </main>
  );
}
