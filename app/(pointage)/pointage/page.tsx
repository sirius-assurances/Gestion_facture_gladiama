"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Clock, CloudOff, Loader2, MapPin, MapPinOff, Truck, Upload, X } from "lucide-react";
import { enregistrerRotation, getMesRotationsAujourdhui, getRotationFormOptions } from "@/app/actions/pointage";
import { useOfflineSync, useServiceWorker } from "@/lib/offline/use-offline";

type Options = Awaited<ReturnType<typeof getRotationFormOptions>>;
type Camion = Options["camions"][number];
type Rotation = Awaited<ReturnType<typeof getMesRotationsAujourdhui>>[number];

const SOCIETE_KEY = "pointage_last_societe";

function useSavedSociete() {
  const [value, setValue] = useState("");
  useEffect(() => {
    try { setValue(localStorage.getItem(SOCIETE_KEY) ?? ""); } catch { /* noop */ }
  }, []);
  const set = useCallback((v: string) => {
    setValue(v);
    try { localStorage.setItem(SOCIETE_KEY, v); } catch { /* noop */ }
  }, []);
  return [value, set] as const;
}

function GpsIndicator({ status }: { status: "searching" | "ok" | "denied" | "unavailable" }) {
  const styles = {
    ok: "bg-[#e5f4ed] text-[#21744d]",
    searching: "bg-[#fff1df] text-[#a95b16] animate-pulse",
    denied: "bg-[#fdf2f2] text-[#a33a3a]",
    unavailable: "bg-[#fdf2f2] text-[#a33a3a]",
  };
  const labels = { ok: "GPS", searching: "GPS…", denied: "GPS refusé", unavailable: "GPS indispo." };
  const Icon = status === "denied" || status === "unavailable" ? MapPinOff : MapPin;
  return (
    <div className={`flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold ${styles[status]}`}>
      <Icon size={12} />
      <span>{labels[status]}</span>
    </div>
  );
}

export default function SaisieRotationPage() {
  useServiceWorker();
  const { online, pendingCount, syncing, queueRotation } = useOfflineSync();
  const [options, setOptions] = useState<Options | null>(null);
  const [rotations, setRotations] = useState<Rotation[]>([]);
  const [societeFiltre, setSocieteFiltre] = useSavedSociete();
  const [camionId, setCamionId] = useState("");
  const [carriereId, setCarriereId] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{ matricule: string; numeroRotation: number } | null>(null);
  const [offlineConfirmation, setOfflineConfirmation] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<"searching" | "ok" | "denied" | "unavailable">("searching");
  const [tappedId, setTappedId] = useState("");
  const confirmTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const carriereRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    Promise.all([getRotationFormOptions(), getMesRotationsAujourdhui()])
      .then(([opts, rots]) => {
        setOptions(opts);
        setRotations(rots);
        if (opts.carriereId) {
          setCarriereId(opts.carriereId);
        } else if (opts.carrieres.length === 1) {
          setCarriereId(opts.carrieres[0].id);
        }
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Erreur de chargement."))
      .finally(() => setLoading(false));

    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        () => setGpsStatus("ok"),
        (err) => setGpsStatus(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable"),
        { timeout: 5000 },
      );
    } else {
      setGpsStatus("unavailable");
    }
  }, []);

  const societes = [...new Set((options?.camions ?? []).map((c) => c.societeNom))].sort();
  const camionsFiltres = (options?.camions ?? []).filter((c) => !societeFiltre || c.societeNom === societeFiltre);
  const lastRotation = rotations[0];
  const carriereReady = !!(options?.carriereId || carriereId);

  const rotationsParCamion = new Map<string, number>();
  for (const r of rotations) {
    const key = r.matricule;
    rotationsParCamion.set(key, (rotationsParCamion.get(key) ?? 0) + 1);
  }

  async function handleSubmit(camion: Camion) {
    if (submitting) return;

    if (!carriereReady) {
      carriereRef.current?.focus();
      carriereRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      setError("Sélectionnez d'abord une carrière");
      return;
    }

    setCamionId(camion.id);
    setTappedId(camion.id);
    setSubmitting(true);
    setError("");
    setConfirmation(null);
    setOfflineConfirmation(null);
    clearTimeout(confirmTimer.current);

    let latitude: number | undefined;
    let longitude: number | undefined;
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 10_000,
          maximumAge: 30_000,
        }),
      );
      latitude = position.coords.latitude;
      longitude = position.coords.longitude;
      setGpsStatus("ok");
    } catch {
      // Server enforces GPS when carrière has coordinates configured.
    }

    const payload = {
      camionId: camion.id,
      carriereId: options?.carriereId ? undefined : carriereId || undefined,
      latitude,
      longitude,
    };

    try {
      const result = await enregistrerRotation(payload);
      setConfirmation({ matricule: camion.matricule, numeroRotation: result.numeroRotation });
      const newRotation: Rotation = {
        id: crypto.randomUUID(),
        matricule: camion.matricule,
        type: camion.type,
        societeNom: camion.societeNom,
        carriereNom: options?.carriereFixe ?? "—",
        numeroRotation: result.numeroRotation,
        heure: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
        statut: "VALIDE",
      };
      setRotations((prev) => [newRotation, ...prev]);
      setCamionId("");
      try { navigator.vibrate?.(100); } catch { /* noop */ }
      confirmTimer.current = setTimeout(() => setConfirmation(null), 5000);
    } catch (err) {
      const isNetworkError = !navigator.onLine || (err instanceof TypeError && err.message.includes("fetch"));
      if (isNetworkError) {
        await queueRotation(payload);
        setOfflineConfirmation(camion.matricule);
        setCamionId("");
        try { navigator.vibrate?.([50, 50, 50]); } catch { /* noop */ }
        confirmTimer.current = setTimeout(() => setOfflineConfirmation(null), 5000);
      } else {
        setError(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.");
        setCamionId("");
      }
    } finally {
      setSubmitting(false);
      setTimeout(() => setTappedId(""), 300);
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#e4e3dd] border-t-[#e8712b]" />
        <p className="text-sm text-[#6f7885]">Chargement…</p>
      </main>
    );
  }

  const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const petits = rotations.filter((r) => r.type === "PETIT" && r.statut === "VALIDE").length;
  const grands = rotations.filter((r) => r.type === "GRAND" && r.statut === "VALIDE").length;

  return (
    <main className="px-4 pb-4 pt-5 sm:px-8">
      {/* ══════════ DASHBOARD ══════════ */}
      <div className="mb-5 rounded-2xl bg-gradient-to-br from-[#172238] to-[#1e3050] p-3.5 text-white shadow-lg sm:p-5">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-base font-bold sm:text-lg">{options?.pointeurNom}</p>
            <p className="text-[11px] capitalize text-white/60">{today}</p>
          </div>
          <GpsIndicator status={gpsStatus} />
        </div>

        <div className="mb-3 flex items-end gap-3">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#e8712b] shadow-md sm:h-20 sm:w-20">
            <span className="text-3xl font-black sm:text-4xl">{rotations.length}</span>
          </div>
          <div className="min-w-0 pb-0.5">
            <p className="text-sm font-semibold text-white/90">rotation{rotations.length > 1 ? "s" : ""} aujourd&apos;hui</p>
            {lastRotation && (
              <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-white/50">
                <Clock size={10} className="shrink-0" />
                Dernière à {lastRotation.heure} — {lastRotation.matricule}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-white/10 px-2 py-2 text-center backdrop-blur-sm">
            <p className="text-lg font-bold sm:text-xl">{petits}</p>
            <p className="text-[9px] font-semibold text-white/60 sm:text-[10px]">Petits</p>
          </div>
          <div className="rounded-xl bg-white/10 px-2 py-2 text-center backdrop-blur-sm">
            <p className="text-lg font-bold sm:text-xl">{grands}</p>
            <p className="text-[9px] font-semibold text-white/60 sm:text-[10px]">Grands</p>
          </div>
          <div className="rounded-xl bg-white/10 px-2 py-2 text-center backdrop-blur-sm">
            <p className="text-lg font-bold sm:text-xl">{rotations.filter((r) => r.statut === "VALIDE").length}</p>
            <p className="text-[9px] font-semibold text-white/60 sm:text-[10px]">Validées</p>
          </div>
        </div>

        {options?.carriereFixe && (
          <div className="mt-3 flex items-center gap-1.5 text-xs text-white/50">
            <MapPin size={12} />
            <span>{options.carriereFixe}</span>
          </div>
        )}
      </div>

      {/* ══════════ CARRIÈRE SELECT (prominent when not set) ══════════ */}
      {!options?.carriereFixe && (
        <div className={`mb-4 rounded-2xl border-2 p-3.5 transition-colors sm:p-4 ${
          !carriereReady ? "border-[#e8712b] bg-[#fff7f2]" : "border-[#e4e3dd] bg-[#fbfaf7]"
        }`}>
          <div className="mb-2 flex items-center gap-1.5">
            <MapPin size={14} className={`shrink-0 ${!carriereReady ? "text-[#e8712b]" : "text-[#6f7885]"}`} />
            <span className={`text-[11px] font-bold uppercase leading-tight tracking-wide sm:text-xs ${!carriereReady ? "text-[#e8712b]" : "text-[#6f7885]"}`}>
              {!carriereReady ? "Sélectionnez une carrière" : "Carrière"}
            </span>
          </div>
          <div className="relative">
            <select
              className={`w-full appearance-none rounded-xl border bg-white px-3 py-3 pr-9 text-sm font-semibold outline-none transition sm:px-4 sm:py-3.5 sm:pr-10 ${
                !carriereReady
                  ? "border-[#e8712b] text-[#172238] ring-2 ring-[#e8712b]/20"
                  : "border-[#d9d8d1] text-[#172238]"
              }`}
              onChange={(e) => { setCarriereId(e.target.value); setError(""); }}
              ref={carriereRef}
              value={carriereId}
            >
              <option value="">Choisir la carrière…</option>
              {options?.carrieres.map((c) => (
                <option key={c.id} value={c.id}>{c.nom}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#6f7885]" size={18} />
          </div>
        </div>
      )}

      {/* ══════════ OFFLINE BANNER ══════════ */}
      {!online && (
        <div className="mb-3 flex items-center gap-2.5 rounded-2xl border border-[#f5dba8] bg-[#fff8ea] p-3 text-[#8a6118] sm:gap-3 sm:p-4">
          <CloudOff size={16} className="shrink-0" />
          <p className="flex-1 text-[13px] font-semibold leading-tight sm:text-sm">Mode hors-ligne — envoi au retour du réseau</p>
        </div>
      )}

      {pendingCount > 0 && (
        <div className="mb-3 flex items-center gap-2.5 rounded-2xl border border-[#d1d9e8] bg-[#eef2f9] p-3 text-[#3b5998] sm:gap-3 sm:p-4">
          {syncing ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <Upload size={16} className="shrink-0" />}
          <p className="flex-1 text-[13px] font-semibold leading-tight sm:text-sm">
            {syncing
              ? "Synchronisation en cours…"
              : `${pendingCount} rotation${pendingCount > 1 ? "s" : ""} en attente d'envoi`}
          </p>
        </div>
      )}

      {/* ══════════ FEEDBACK ══════════ */}
      {confirmation && (
        <div className="mb-3 flex items-center gap-2.5 rounded-2xl border border-[#bfe7d2] bg-[#f1fbf5] p-3 text-[#21744d] sm:gap-3 sm:p-4">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#21744d] sm:h-8 sm:w-8">
            <Check size={14} className="text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold sm:text-sm">Rotation N°{confirmation.numeroRotation}</p>
            <p className="truncate text-[11px] sm:text-xs">{confirmation.matricule} enregistré</p>
          </div>
          <button className="shrink-0" onClick={() => setConfirmation(null)} type="button"><X size={14} /></button>
        </div>
      )}
      {offlineConfirmation && (
        <div className="mb-3 flex items-center gap-2.5 rounded-2xl border border-[#f5dba8] bg-[#fff8ea] p-3 text-[#8a6118] sm:gap-3 sm:p-4">
          <CloudOff size={14} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold sm:text-sm">Enregistré localement</p>
            <p className="truncate text-[11px] sm:text-xs">{offlineConfirmation} — envoi au retour du réseau</p>
          </div>
          <button className="shrink-0" onClick={() => setOfflineConfirmation(null)} type="button"><X size={14} /></button>
        </div>
      )}
      {error && (
        <div className="mb-3 flex items-center gap-2.5 rounded-2xl border border-[#f3c9c9] bg-[#fdf2f2] p-3 text-[#a33a3a] sm:gap-3 sm:p-4">
          <p className="flex-1 text-[13px] leading-tight sm:text-sm">{error}</p>
          <button className="shrink-0" onClick={() => setError("")} type="button"><X size={14} /></button>
        </div>
      )}

      {/* ══════════ SAISIE RAPIDE ══════════ */}
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-bold text-[#172238]">
          Tap un camion pour pointer
        </h2>
        <span className="text-xs text-[#6f7885]">{camionsFiltres.length} camion{camionsFiltres.length > 1 ? "s" : ""}</span>
      </div>

      {/* Société filter chips */}
      {societes.length > 1 && (
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
              !societeFiltre ? "bg-[#172238] text-white shadow-md" : "bg-white text-[#6f7885] shadow-sm"
            }`}
            onClick={() => setSocieteFiltre("")}
            type="button"
          >
            Toutes
          </button>
          {societes.map((nom) => (
            <button
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                societeFiltre === nom ? "bg-[#172238] text-white shadow-md" : "bg-white text-[#6f7885] shadow-sm"
              }`}
              key={nom}
              onClick={() => setSocieteFiltre(nom)}
              type="button"
            >
              {nom}
            </button>
          ))}
        </div>
      )}

      {/* Camion grid — large touch targets */}
      {camionsFiltres.length === 0 ? (
        <p className="rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-8 text-center text-sm text-[#6f7885]">
          Aucun camion actif{societeFiltre ? ` pour ${societeFiltre}` : ""}.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          {camionsFiltres.map((camion) => {
            const isSubmitting = camionId === camion.id && submitting;
            const justTapped = tappedId === camion.id;
            const count = rotationsParCamion.get(camion.matricule) ?? 0;
            return (
              <button
                className={`relative flex min-h-[90px] flex-col items-center justify-center gap-1 rounded-2xl border-2 p-2.5 text-center transition-all duration-150 select-none sm:min-h-[100px] sm:p-3 ${
                  isSubmitting
                    ? "scale-[0.95] border-[#e8712b] bg-[#fff7f2] shadow-lg"
                    : justTapped
                      ? "scale-[0.97] border-[#e8712b] bg-[#fff7f2]"
                      : !carriereReady
                        ? "border-[#e4e3dd] bg-[#f5f4f0] opacity-60"
                        : "border-[#e4e3dd] bg-white shadow-sm active:scale-[0.95] active:border-[#e8712b] active:bg-[#fff7f2] active:shadow-lg"
                }`}
                disabled={submitting}
                key={camion.id}
                onClick={() => handleSubmit(camion)}
                type="button"
              >
                {/* Rotation count badge */}
                {count > 0 && (
                  <div className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#e8712b] text-[10px] font-black text-white shadow">
                    {count}
                  </div>
                )}

                <Truck
                  className={camion.type === "GRAND" ? "text-[#172238]" : "text-[#e8712b]"}
                  size={camion.type === "GRAND" ? 32 : 26}
                />
                <span className="text-sm font-bold text-[#172238]">{camion.matricule}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  camion.type === "PETIT"
                    ? "bg-[#fff1df] text-[#a95b16]"
                    : "bg-[#eceef1] text-[#67717c]"
                }`}>
                  {camion.type === "PETIT" ? "Petit" : "Grand"}
                </span>
                {!societeFiltre && societes.length > 1 && (
                  <span className="text-[10px] text-[#6f7885]">{camion.societeNom}</span>
                )}

                {/* Loading overlay */}
                {isSubmitting && (
                  <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-white/80 backdrop-blur-[2px]">
                    <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#e4e3dd] border-t-[#e8712b]" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </main>
  );
}
