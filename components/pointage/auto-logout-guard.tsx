"use client";

import { useEffect } from "react";
import { useSignOut } from "@/components/layout/use-sign-out";
import { getPendingCount } from "@/lib/offline/rotation-queue";

const LAST_ACTIVE_KEY = "pointage_last_active_date";

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Field phones routinely stay logged in and open overnight. Forcing a fresh
 * login once the calendar day has rolled over keeps a session from silently
 * surviving for days and makes "who pointed what, and when" unambiguous —
 * each day starts with a deliberate sign-in, not a session carried over from
 * yesterday's shift.
 */
export default function AutoLogoutGuard({ enabled }: { enabled: boolean }) {
  const signOut = useSignOut();

  useEffect(() => {
    if (!enabled) return;
    async function checkDayRollover() {
      let lastActive: string | null = null;
      try {
        lastActive = localStorage.getItem(LAST_ACTIVE_KEY);
      } catch {
        return;
      }
      const today = todayKey();
      if (lastActive && lastActive !== today) {
        // Signing back in needs the network, and a pending rotation would be
        // lost on sign-out. Never strand a field pointeur offline or with work
        // still queued — defer the daily logout until they're online and clear.
        if (!navigator.onLine) return;
        let pending = 0;
        try {
          pending = await getPendingCount();
        } catch {
          /* IndexedDB unavailable — treat as nothing queued */
        }
        if (pending > 0) return;
        signOut();
        return;
      }
      try {
        localStorage.setItem(LAST_ACTIVE_KEY, today);
      } catch {
        /* noop */
      }
    }

    checkDayRollover();
    document.addEventListener("visibilitychange", checkDayRollover);
    return () => document.removeEventListener("visibilitychange", checkDayRollover);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return null;
}
