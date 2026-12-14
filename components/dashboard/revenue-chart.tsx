"use client";

import { useState } from "react";
import { formatCfa } from "@/lib/format";

export type RevenuePoint = { label: string; total: number; paid: number };

type Props = { data: RevenuePoint[] };

export default function RevenueChart({ data }: Props) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.total));
  const niceMax = Math.ceil(max / 100000) * 100000;

  const W = 800;
  const H = 240;
  const padL = 10;
  const padR = 10;
  const padT = 20;
  const padB = 28;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const barW = (innerW / data.length) * 0.6;
  const groupW = innerW / data.length;

  const yTicks = 4;
  const ticks = Array.from({ length: yTicks + 1 }, (_, i) => (niceMax / yTicks) * i);

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" preserveAspectRatio="none" role="img" aria-label="Évolution du CA mensuel">
        {/* grid */}
        {ticks.map((t, i) => {
          const y = padT + innerH - (t / niceMax) * innerH;
          return (
            <g key={i}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e4e3dd" strokeWidth="0.5" strokeDasharray={i === 0 ? "0" : "3 3"} />
            </g>
          );
        })}

        {/* bars */}
        {data.map((d, i) => {
          const totalH = (d.total / niceMax) * innerH;
          const paidH = (d.paid / niceMax) * innerH;
          const x = padL + i * groupW + (groupW - barW) / 2;
          const yTotal = padT + innerH - totalH;
          const yPaid = padT + innerH - paidH;
          const pendingH = totalH - paidH;
          const isHover = hoverIdx === i;
          return (
            <g key={i} onMouseEnter={() => setHoverIdx(i)} onMouseLeave={() => setHoverIdx(null)} style={{ cursor: "pointer" }}>
              {/* invisible hitbox */}
              <rect x={padL + i * groupW} y={padT} width={groupW} height={innerH} fill="transparent" />
              {/* pending (top) */}
              {pendingH > 0 && (
                <rect x={x} y={yTotal} width={barW} height={pendingH} fill="#e8712b" opacity={isHover ? 1 : 0.85} rx="2" />
              )}
              {/* paid (bottom) */}
              {paidH > 0 && (
                <rect x={x} y={yPaid} width={barW} height={paidH} fill="#21744d" opacity={isHover ? 1 : 0.85} rx="2" />
              )}
              {/* month label */}
              <text x={x + barW / 2} y={H - 10} textAnchor="middle" fontSize="11" fill="#6f7885" fontWeight={isHover ? 700 : 500}>
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Tooltip */}
      {hoverIdx !== null && (
        <div
          className="pointer-events-none absolute rounded-lg bg-[#172238] px-3 py-2 text-xs text-white shadow-lg"
          style={{
            left: `${((hoverIdx + 0.5) / data.length) * 100}%`,
            transform: "translate(-50%, -100%)",
            top: 4,
            whiteSpace: "nowrap",
          }}
        >
          <div className="font-bold">{data[hoverIdx].label}</div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-sm bg-[#21744d]" />
            Payé {formatCfa(data[hoverIdx].paid)}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-sm bg-[#e8712b]" />
            En attente {formatCfa(data[hoverIdx].total - data[hoverIdx].paid)}
          </div>
          <div className="mt-0.5 border-t border-white/20 pt-0.5">
            Total {formatCfa(data[hoverIdx].total)}
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="mt-2 flex items-center justify-center gap-5 text-xs text-[#6f7885]">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#21744d]" /> Payé
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#e8712b]" /> En attente
        </span>
      </div>
    </div>
  );
}
