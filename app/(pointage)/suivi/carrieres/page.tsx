"use client";

import { useEffect, useState } from "react";
import { Plus, Save } from "lucide-react";
import { createCarriere, listCarrieres, setCarriereActive, updateCarriere } from "@/app/actions/pointage";
import BackLink from "@/components/layout/back-link";

type Carriere = Awaited<ReturnType<typeof listCarrieres>>[number];

const inputClass = "w-full rounded-lg border border-[#d9d8d1] bg-white px-3 py-2 text-sm outline-none focus:border-[#e8712b]";

function CarriereRow({ carriere, onSaved }: { carriere: Carriere; onSaved: () => void }) {
  const [nom, setNom] = useState(carriere.nom);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await updateCarriere(carriere.id, { nom, latitude: carriere.latitude, longitude: carriere.longitude, rayonGps: carriere.rayonGps });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-4">
      <input className={`${inputClass} max-w-xs`} onChange={(event) => setNom(event.target.value)} value={nom} />
      <button className="inline-flex items-center gap-1.5 rounded-lg bg-[#172238] px-3 py-2 text-xs font-semibold text-white disabled:opacity-60" disabled={saving || nom === carriere.nom} onClick={save} type="button">
        <Save size={14} /> Renommer
      </button>
      <label className="ml-auto flex items-center gap-2 text-xs font-semibold text-[#6f7885]">
        <input checked={carriere.actif} onChange={(event) => setCarriereActive(carriere.id, event.target.checked).then(onSaved)} type="checkbox" className="h-4 w-4 accent-[#e8712b]" />
        Active
      </label>
    </div>
  );
}

export default function CarrieresPage() {
  const [carrieres, setCarrieres] = useState<Carriere[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [nom, setNom] = useState("");
  const [creating, setCreating] = useState(false);

  function reload() {
    listCarrieres().then(setCarrieres);
  }

  useEffect(reload, []);

  async function handleCreate() {
    if (!nom.trim() || creating) return;
    setCreating(true);
    try {
      await createCarriere({ nom: nom.trim() });
      setNom("");
      setShowForm(false);
      reload();
    } finally {
      setCreating(false);
    }
  }

  return (
    <main className="min-h-dvh bg-[#f5f4f0] px-4 py-5 sm:px-8 lg:px-12 lg:py-10">
      <BackLink className="mb-4" href="/suivi" />
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-[var(--font-space-grotesk)] text-2xl font-bold tracking-tight text-[#172238] sm:text-3xl">Carrières</h1>
        <button className="inline-flex items-center gap-2 rounded-xl bg-[#e8712b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d86322]" onClick={() => setShowForm(!showForm)} type="button">
          <Plus size={17} /> Nouvelle carrière
        </button>
      </div>

      {showForm && (
        <div className="mb-6 flex items-end gap-3 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Nom</span>
            <input className={inputClass} onChange={(event) => setNom(event.target.value)} placeholder="Ex. Carrière Sébikotane" value={nom} />
          </label>
          <button className="rounded-xl bg-[#172238] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={creating} onClick={handleCreate} type="button">
            Créer
          </button>
        </div>
      )}

      <div className="space-y-3">
        {carrieres.map((carriere) => (
          <CarriereRow carriere={carriere} key={carriere.id} onSaved={reload} />
        ))}
      </div>
    </main>
  );
}
