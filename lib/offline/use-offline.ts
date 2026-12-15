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
          });
          await removePendingRotation(p.id);
        } catch {
          break;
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
  }) => {
    await enqueueRotation(data);
    await refreshCount();
  }, [refreshCount]);

  return { online, pendingCount, pendingItems, syncing, queueRotation, syncPending, discardPending, refreshCount };
}

export function useServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw-pointage.js").catch(() => {});
    }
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
    let refreshed = false;
    function onControllerChange() {
      if (refreshed) return;
      refreshed = true;
      setUpdateAvailable(true);
    }
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
  }, []);

  const reload = useCallback(() => window.location.reload(), []);

  return { updateAvailable, reload };
}
