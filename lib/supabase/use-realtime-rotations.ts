"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Subscribes to INSERT events on pointage.rotations via Supabase Realtime.
 * Calls `onNewRotation` each time a row is inserted, letting the consumer
 * refresh its data without polling.  Falls back gracefully if Realtime is
 * unavailable (the 30s polling in the dashboard still works).
 */
export function useRealtimeRotations(onNewRotation: () => void) {
  const cbRef = useRef(onNewRotation);
  // Keep the ref pointed at the latest callback without re-subscribing — but
  // update it after render (in an effect), not during, which React forbids.
  useEffect(() => {
    cbRef.current = onNewRotation;
  });

  useEffect(() => {
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;

    try {
      const supabase = createClient();
      channel = supabase
        .channel("dashboard-rotations")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "pointage", table: "rotations" },
          () => cbRef.current(),
        )
        .subscribe();
    } catch {
      // Realtime unavailable — silent fallback to polling
    }

    return () => {
      channel?.unsubscribe();
    };
  }, []);
}
