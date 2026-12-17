"use client";

import { useEffect, useState } from "react";
import { Check, Link2, Plus, RefreshCw, Save } from "lucide-react";
import { createSociete, lancerSeedPointage, listSocietes, regenererTokenTransparence, setSocieteActive, updateSociete } from "@/app/actions/pointage";
import BackLink from "@/components/layout/back-link";

type Societe = Awaited<ReturnType<typeof listSocietes>>[number];

const inputClass = "w-full rounded-lg border border-[#d9d8d1] bg-white px-3 py-2 text-sm outline-none focus:border-[#e8712b]";

function SocieteRow({ societe, onSaved }: { societe: Societe; onSaved: () => void }) {
  const [form, setForm] = useState(societe);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await updateSociete(societe.id, {
        nom: form.nom,
        modeFacturation: form.modeFacturation,
        prixPetitCamion: form.prixPetitCamion,
        prixGrandCamion: form.prixGrandCamion,
        prixTonne: form.prixTonne,
        tonnageParChargement: form.tonnageParChargement,
        tvaApplicable: form.tvaApplicable,
        tauxTva: form.tauxTva,
        telephone: form.telephone,
        email: form.email,
        adresse: form.adresse,
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
      <div className="mb-4 flex items-center justify-between">
        <input
          className="rounded-lg border border-[#d9d8d1] bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#e8712b]"
          onChange={(event) => setForm({ ...form, nom: event.target.value })}
          value={form.nom}
        />
        <label className="flex items-center gap-2 text-xs font-semibold text-[#6f7885]">
          <input checked={form.actif} onChange={(event) => setSocieteActive(societe.id, event.target.checked).then(onSaved)} type="checkbox" className="h-4 w-4 accent-[#e8712b]" />
          Active
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Mode de facturation</span>
          <select
            className={inputClass}
            onChange={(event) => setForm({ ...form, modeFacturation: event.target.value as "ROTATION" | "TONNAGE" })}
            value={form.modeFacturation}
          >
            <option value="ROTATION">Par rotation</option>
            <option value="TONNAGE">Par tonnage</option>
          </select>
        </label>

        {form.modeFacturation === "ROTATION" ? (
          <>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Prix petit camion (FCFA)</span>
              <input className={inputClass} onChange={(event) => setForm({ ...form, prixPetitCamion: Number(event.target.value) })} type="number" value={form.prixPetitCamion ?? 0} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Prix grand camion (FCFA)</span>
              <input className={inputClass} onChange={(event) => setForm({ ...form, prixGrandCamion: Number(event.target.value) })} type="number" value={form.prixGrandCamion ?? 0} />
            </label>
          </>
        ) : (
          <>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Prix par tonne (FCFA)</span>
              <input className={inputClass} onChange={(event) => setForm({ ...form, prixTonne: Number(event.target.value) })} type="number" value={form.prixTonne ?? 0} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Tonnage par chargement</span>
              <input className={inputClass} onChange={(event) => setForm({ ...form, tonnageParChargement: Number(event.target.value) })} type="number" value={form.tonnageParChargement ?? 0} />
            </label>
          </>
        )}

        <label className="flex items-center justify-between rounded-lg border border-[#e4e3dd] bg-white px-3 py-2">
          <span className="text-xs font-semibold text-[#6f7885]">TVA applicable</span>
          <input checked={form.tvaApplicable} onChange={(event) => setForm({ ...form, tvaApplicable: event.target.checked })} type="checkbox" className="h-4 w-4 accent-[#e8712b]" />
        </label>
        {form.tvaApplicable && (
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Taux TVA (%)</span>
            <input className={inputClass} onChange={(event) => setForm({ ...form, tauxTva: Number(event.target.value) })} type="number" value={form.tauxTva} />
          </label>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          className="inline-flex items-center gap-2 rounded-xl bg-[#e8712b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d86322] disabled:opacity-60"
          disabled={saving}
          onClick={save}
          type="button"
        >
          <Save size={16} /> {saving ? "Enregistrement…" : "Enregistrer"}
        </button>

        {societe.tokenTransparence && (
          <button
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#e4e3dd] px-3 py-1.5 text-xs font-semibold text-[#172238] hover:border-[#d9d8d1]"
            onClick={() => {
              const url = `${window.location.origin}/transparence/${societe.tokenTransparence}`;
              navigator.clipboard.writeText(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            type="button"
          >
            {copied ? <><Check size={13} /> Copié !</> : <><Link2 size={13} /> Lien transparence</>}
          </button>
        )}

        <button
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#e4e3dd] px-3 py-1.5 text-xs font-semibold text-[#6f7885] hover:border-[#d9d8d1] disabled:opacity-60"
          disabled={regenerating}
          onClick={async () => {
            setRegenerating(true);
            try {
              await regenererTokenTransparence(societe.id);
              onSaved();
            } finally {
              setRegenerating(false);
            }
          }}
          title="Révoquer l'ancien lien et en générer un nouveau"
          type="button"
        >
          <RefreshCw size={13} /> {regenerating ? "…" : "Nouveau lien"}
        </button>
      </div>
    </div>
  );
}

export default function SocietesPage() {
  const [societes, setSocietes] = useState<Societe[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [nouveauNom, setNouveauNom] = useState("");
  const [nouveauMode, setNouveauMode] = useState<"ROTATION" | "TONNAGE">("ROTATION");
  const [creating, setCreating] = useState(false);
  const [seeding, setSeeding] = useState(false);

  function reload() {
    listSocietes().then(setSocietes);
  }

  useEffect(reload, []);

  async function handleCreate() {
    if (!nouveauNom.trim() || creating) return;
    setCreating(true);
    try {
      await createSociete({ nom: nouveauNom.trim(), modeFacturation: nouveauMode, tvaApplicable: false });
      setNouveauNom("");
      setShowForm(false);
      reload();
    } finally {
      setCreating(false);
    }
  }

  async function handleSeed() {
    if (seeding) return;
    setSeeding(true);
    try {
      await lancerSeedPointage();
      reload();
    } finally {
      setSeeding(false);
    }
  }

  return (
    <main className="min-h-dvh bg-[#f5f4f0] px-4 py-5 sm:px-8 lg:px-12 lg:py-10">
      <BackLink className="mb-4" href="/suivi" />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[var(--font-space-grotesk)] text-2xl font-bold tracking-tight text-[#172238] sm:text-3xl">Sociétés</h1>
        <div className="flex gap-3">
          {societes.length === 0 && (
            <button
              className="inline-flex items-center gap-2 rounded-xl border border-[#e4e3dd] bg-white px-4 py-2.5 text-sm font-semibold text-[#172238] hover:border-[#d9d8d1] disabled:opacity-60"
              disabled={seeding}
              onClick={handleSeed}
              type="button"
            >
              {seeding ? "Import…" : "Importer les sociétés/camions connus"}
            </button>
          )}
          <button
            className="inline-flex items-center gap-2 rounded-xl bg-[#e8712b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d86322]"
            onClick={() => setShowForm(!showForm)}
            type="button"
          >
            <Plus size={17} /> Nouvelle société
          </button>
        </div>
      </div>

      {showForm && (
        <div className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Nom</span>
            <input className={inputClass} onChange={(event) => setNouveauNom(event.target.value)} placeholder="Ex. TCP" value={nouveauNom} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Mode</span>
            <select className={inputClass} onChange={(event) => setNouveauMode(event.target.value as "ROTATION" | "TONNAGE")} value={nouveauMode}>
              <option value="ROTATION">Par rotation</option>
              <option value="TONNAGE">Par tonnage</option>
            </select>
          </label>
          <button className="rounded-xl bg-[#172238] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={creating} onClick={handleCreate} type="button">
            Créer
          </button>
        </div>
      )}

      <div className="space-y-4">
        {societes.map((societe) => (
          <SocieteRow key={societe.id} societe={societe} onSaved={reload} />
        ))}
      </div>
    </main>
  );
}
