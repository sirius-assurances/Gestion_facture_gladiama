"use client";

import { RefreshCw } from "lucide-react";
import { usePwaUpdate } from "@/lib/offline/use-offline";

export default function PwaUpdateBanner() {
  const { updateAvailable, reload } = usePwaUpdate();
  if (!updateAvailable) return null;

  return (
    <div className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-[#172238] px-4 py-2.5 text-white sm:px-8">
      <p className="text-xs font-semibold">Nouvelle version disponible</p>
      <button
        className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#e8712b] px-3 py-1.5 text-[11px] font-bold transition active:scale-95"
        onClick={reload}
        type="button"
      >
        <RefreshCw size={12} /> Recharger
      </button>
    </div>
  );
}
