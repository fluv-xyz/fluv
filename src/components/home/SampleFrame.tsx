"use client";

import Link from "next/link";
import { HOME_SAMPLE } from "@/config/presets";
import { LineRow, timeOf } from "@/components/report/LineRow";
import { useSample } from "@/components/home/useSample";
import type { Line } from "@/lib/report/types";

/*
 * The framed "product video" slot of each feature row, built from ONE live report (the home sample token, fetched once).
 * Lines type in when the frame enters the view (data-rows). While loading, the frame says so; on failure it says that too.
 */
export function SampleFrame({ section, title, pick }: { section: 1 | 2 | 3 | 4; title: string; pick?: (l: Line) => boolean }) {
  const { report, failed } = useSample();
  const lines = report ? report.lines.filter((l) => (pick ? pick(l) : l.section === section)).slice(0, section === 4 ? 7 : 6) : [];
  const holders = section === 3 && report ? report.lines.filter((l) => l.section === 3) : [];
  return (
    <div className="pframe">
      <div className="screen flicker px-4 py-10 sm:px-12 sm:py-14">
        <span className="sweep" aria-hidden="true" />
        <div className="ui-card relative z-[1]">
          <div className="bar">
            <span>
              {title} · {report?.symbol ?? HOME_SAMPLE.label}
            </span>
            <span className="text-[var(--faint)]">{report ? `#${report.block.toLocaleString("en-US")} · ${timeOf(report.checkedAt)}` : failed ? "not available" : "reading…"}</span>
          </div>
          <div className="px-4 pb-3" data-rows="">
            {report ? (
              lines.map((l) => <LineRow key={l.id} line={l} compact />)
            ) : (
              <p className="py-8 text-center text-[var(--faint)]">{failed ? "The live report could not be read right now. Open the check page to try again." : "Reading a live report from Robinhood Chain…"}</p>
            )}
          </div>
          {section === 3 && holders.length ? <HolderBars lines={holders} /> : null}
          <div className="flex items-center justify-between gap-3 border-t border-[#2f2b27] px-4 py-2 text-[11.5px] text-[var(--faint)]">
            <span>
              <span className="live-dot" />
              Live report, not a recording
            </span>
            <Link href={`/report/${HOME_SAMPLE.address}`} className="text-[var(--orange-soft)] hover:text-white">
              Open full report →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function HolderBars({ lines }: { lines: Line[] }) {
  const rows = lines
    .map((l) => ({ l, pct: Number(/\(([\d.]+)%/.exec(l.value)?.[1] ?? NaN) }))
    .filter((r) => Number.isFinite(r.pct));
  if (!rows.length) return null;
  return (
    <div className="grid gap-2 px-4 pb-4" data-bars="">
      {rows.map(({ l, pct }) => (
        <div key={l.id} className="grid grid-cols-[minmax(0,1fr)_64px] items-center gap-3 text-[11.5px]">
          <div className="h-3 bg-[#1d1a17]">
            <div className="bar-fill h-3 bg-[var(--orange)]" style={{ width: `${Math.max(1.5, Math.min(100, pct))}%` }} />
          </div>
          <span className="text-right">{pct.toFixed(2)}%</span>
        </div>
      ))}
      <p className="text-[11px] text-[var(--faint)]">Share of supply per known address, read at the report block.</p>
    </div>
  );
}
