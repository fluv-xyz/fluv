"use client";

import Link from "next/link";
import { PRESETS } from "@/config/presets";
import { useJson } from "@/lib/useJson";
import type { FeedEntry } from "@/lib/report/types";

/* A slow marquee of tokens checked on this site (from /api/feed). Before anyone has checked a token it shows the presets, labelled as such. */
export function FeedTicker() {
  const { data } = useJson<{ recent: FeedEntry[] }>("/api/feed", 60_000);
  const recent = data?.recent ?? [];
  const items = recent.length
    ? recent.map((e) => ({ href: `/report/${e.token}`, sym: e.symbol ?? e.token.slice(0, 8), meta: `${e.flags} flag · ${e.notes} note · #${e.block.toLocaleString("en-US")}` }))
    : PRESETS.map((p) => ({ href: `/report/${p.address}`, sym: p.label, meta: `preset · ${p.note}` }));
  const label = recent.length ? "Recently checked on this site" : "Presets (nothing checked yet)";
  const row = [...items, ...items, ...items].slice(0, Math.max(items.length * 2, 8));
  return (
    <div className="border-y-[3px] border-[var(--panel-2)] bg-[#120f0c] py-3" data-testid="feed-ticker">
      <div className="wrap mb-2 flex items-center gap-3">
        <span className="kick text-[12px]">{label}</span>
      </div>
      <div className="overflow-hidden">
        <div className="marquee">
          {[0, 1].map((k) => (
            <div key={k} className="flex shrink-0 gap-3 pr-3" aria-hidden={k === 1 ? "true" : undefined}>
              {row.map((i, n) => (
                <Link key={`${k}-${n}`} href={i.href} tabIndex={k === 1 ? -1 : undefined} className="flex items-center gap-3 border-l-2 border-[var(--orange)] bg-[var(--panel)] px-3 py-1.5 text-[13px] hover:bg-[var(--panel-2)]">
                  <span className="px text-[var(--ink)]">{i.sym}</span>
                  <span className="text-[var(--faint)]">{i.meta}</span>
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
