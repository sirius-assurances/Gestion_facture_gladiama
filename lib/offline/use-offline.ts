"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { enqueueRotation, getPendingRotations, removePendingRotation, type PendingRotation } from "./rotation-queue";
import { enregistrerRotation } from "@/app/actions/pointage";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}
function getSnapshot() { return navigator.onLine; }
function getServerSnapshot() { return true; }

export function useOnlineStatus() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function useOfflineSync() {
  const online = useOnlineStatus();
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingItems, setPendingItems] = useState<PendingRotation[]>([]);
  const [syncErrors, setSyncErrors] = useState<Record<string, string>>({});
  const [syncing, setSyncing] = useState(false);
  const syncInProgress = useRef(false);

  const refreshCount = useCallback(async () => {
    try {
      const items = await getPendingRotations();
      setPendingItems(items);
      setPendingCount(items.length);
    } catch { /* IndexedDB unavailable */ }
  }, []);

  const discardPending = useCallback(async (id: string) => {
    await removePendingRotation(id);
    setSyncErrors((prev) => {
      if (!(id in prev)) return prev;
      const rest = { ...prev };
      delete rest[id];
      return rest;
    });
    await refreshCount();
  }, [refreshCount]);

  const syncPending = useCallback(async () => {
    if (syncInProgress.current || !navigator.onLine) return;
    syncInProgress.current = true;
    setSyncing(true);
    try {
      const pending = await getPendingRotations();
      for (const p of pending) {
        try {
          await enregistrerRotation({
            camionId: p.camionId,
            carriereId: p.carriereId,
            latitude: p.latitude,
            longitude: p.longitude,
            clientTimestamp: p.timestamp,
            clientRequestId: p.id,
          });
          await removePendingRotation(p.id);
          setSyncErrors((prev) => {
            if (!(p.id in prev)) return prev;
            const rest = { ...prev };
            delete rest[p.id];
            return rest;
          });
        } catch (err) {
          // A network drop mid-sync: stop here and resume on reconnect, the
          // rest of the queue is untouched. A business rejection (device,
          // "trop rapprochée"…): record it against this item and keep going,
          // so one bad rotation never blocks the ones behind it.
          if (!navigator.onLine) break;
          setSyncErrors((prev) => ({
            ...prev,
            [p.id]: err instanceof Error ? err.message : "Échec de l'envoi.",
          }));
        }
      }
    } finally {
      syncInProgress.current = false;
      setSyncing(false);
      await refreshCount();
    }
  }, [refreshCount]);

  useEffect(() => { refreshCount(); }, [refreshCount]);

  useEffect(() => {
    if (online && pendingCount > 0) { syncPending(); }
  }, [online, pendingCount, syncPending]);

  const queueRotation = useCallback(async (data: {
    camionId: string;
    carriereId?: string;
    latitude?: number;
    longitude?: number;
    id?: string;
  }) => {
    await enqueueRotation(data);
    await refreshCount();
  }, [refreshCount]);

  return { online, pendingCount, pendingItems, syncErrors, syncing, queueRotation, syncPending, discardPending, refreshCount };
}

export function useServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    let registration: ServiceWorkerRegistration | null = null;
    const checkForUpdate = () => registration?.update().catch(() => {});
    // An installed PWA can stay open for a whole shift without navigating, so
    // the browser's own update check never fires. Poll for a new version when
    // the app regains focus and hourly, so a deploy reaches the field without
    // anyone reopening the app from scratch.
    const onVisible = () => { if (!document.hidden) checkForUpdate(); };
    const interval = setInterval(checkForUpdate, 60 * 60 * 1000);
    document.addEventListener("visibilitychange", onVisible);

    navigator.serviceWorker
      .register("/sw-pointage.js")
      .then((reg) => { registration = reg; })
      .catch(() => {});

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
}

/**
 * Surfaces a "new version available" prompt instead of silently reloading —
 * the SW calls skipWaiting() on install, so a reload mid-tap would be
 * jarring; the pointeur chooses when to pick it up.
 */
export function usePwaUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // On a first-ever visit there is no controller yet; clients.claim() then
    // fires controllerchange for the initial install, which is NOT an update.
    // Only treat it as an update when a controller was already in place.
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshed = false;
    function onControllerChange() {
      if (refreshed || !hadController) return;
      refreshed = true;
      setUpdateAvailable(true);
    }
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
  }, []);

  const reload = useCallback(() => window.location.reload(), []);

  return { updateAvailable, reload };
}
