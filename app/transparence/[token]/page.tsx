"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useParams } from "next/navigation";
import { Truck } from "lucide-react";
import { getTransparenceData } from "@/app/actions/pointage";

type Data = Awaited<ReturnType<typeof getTransparenceData>>;

export default function TransparencePage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;
    getTransparenceData(token)
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Lien invalide."));
  }, [token]);

  if (error) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#f5f4f0] px-4">
        <div className="rounded-2xl border border-[#f3c9c9] bg-[#fdf2f2] px-8 py-6 text-center text-sm text-[#a33a3a]">
          {error}
        </div>
      </main>
    );
  }

  if (!data) {
    return <main className="flex min-h-dvh items-center justify-center text-sm text-[#6f7885]">Chargement…</main>;
  }

  return (
    <main className="min-h-dvh bg-[#f5f4f0] px-4 py-6 sm:px-8 lg:px-12 lg:py-10">
      <div className="mb-1 flex items-center gap-2">
        <Image alt="GLADIAMA" className="h-8 w-auto" src="/images/logo-gladiama.png" width={64} height={32} />
      </div>
      <h1 className="mb-1 font-[var(--font-space-grotesk)] text-2xl font-bold tracking-tight text-[#172238] sm:text-3xl">
        Rotations — {data.societeNom}
      </h1>
      <p className="mb-6 text-sm text-[#6f7885]">
        {data.rotations.length} rotation(s) validée(s) • Lecture seule
      </p>

      <div className="overflow-hidden rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7]">
        <table className="w-full text-sm">
          <thead className="bg-white/60 text-left text-xs font-semibold uppercase tracking-wide text-[#6f7885]">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Heure</th>
              <th className="px-4 py-3">Camion</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Carrière</th>
              <th className="px-4 py-3">N°</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e4e3dd]">
            {data.rotations.map((r, i) => (
              <tr key={i}>
                <td className="px-4 py-3 text-[#172238]">{r.date}</td>
                <td className="px-4 py-3 text-[#6f7885]">{r.heure}</td>
                <td className="px-4 py-3 font-semibold text-[#172238]">{r.matricule}</td>
                <td className="px-4 py-3 text-[#6f7885]">{r.type === "PETIT" ? "Petit" : "Grand"}</td>
                <td className="px-4 py-3 text-[#6f7885]">{r.carriereNom}</td>
                <td className="px-4 py-3 text-[#172238]">{r.numeroRotation}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.rotations.length === 0 && (
          <p className="flex items-center justify-center gap-2 p-8 text-center text-sm text-[#6f7885]">
            <Truck size={16} /> Aucune rotation validée pour cette société.
          </p>
        )}
      </div>

      <p className="mt-6 text-center text-xs text-[#6f7885]">
        GLADIAMA SUARL — Suivi des rotations de camions
      </p>
    </main>
  );
}
