"use client";

import Link from "next/link";
import { explorerAddress, explorerTx, shortAddress } from "@/config/brand";
import { ledgerLive } from "@/config/contracts";
import { useJson } from "@/lib/useJson";
import type { FeedEntry } from "@/lib/report/types";
import type { LedgerView } from "@/lib/server/ledger";
import { CheckBox } from "@/components/report/CheckBox";
import { Tag } from "@/components/site/Kicker";

type Feed = { recent: FeedEntry[]; recentShared: boolean; ledger: LedgerView | null };

const ago = (unix: number) => {
  const s = Math.max(0, Math.floor(Date.now() / 1000 - unix));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
};

/** The feed of checked tokens: reports built on this site (newest first) and digests anchored on FluvReportLedger. */
export function FeedApp() {
  const { data, error, loading } = useJson<Feed>("/api/feed", 30_000);
  const recent = data?.recent ?? [];
  const anchored = data?.ledger?.reports ?? [];
  return (
    <div className="grid grid-cols-1 gap-12">
      <section aria-labelledby="h-recent">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="h-recent" className="disp h-sm">
            Checked on this site
          </h2>
          <Tag kind="live" />
        </div>
        <p className="small mt-2">
          {data ? (data.recentShared ? "Shared across every server instance (store configured)." : "Kept in this server instance's memory: it starts empty after a restart or on another instance.") : null} One row per token, newest check
          first. Nothing here is a ranking.
        </p>
        {loading && !data ? <p className="mt-6 text-[var(--faint)]">Reading the feed…</p> : null}
        {error && !data ? <p className="mt-6 text-[var(--red)]">{error}</p> : null}
        {data && !recent.length ? (
          <div className="panel mt-6 grid gap-4">
            <p className="text-[var(--muted)]">No token has been checked on this instance yet. Check one, and it appears here.</p>
            <CheckBox compact />
          </div>
        ) : null}
        {recent.length ? (
          <div className="mt-6 overflow-x-auto">
            <table className="tbl" data-testid="feed-recent">
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Flags</th>
                  <th>Notes</th>
                  <th>N/A</th>
                  <th>Block</th>
                  <th>Checked</th>
                  <th>Digest</th>
                </tr>
              </thead>
              <tbody data-rows="">
                {recent.map((e) => (
                  <tr key={e.token}>
                    <td>
                      <Link href={`/report/${e.token}`} className="hover:text-[var(--orange)]">
                        <span className="text-white">{e.symbol ?? "?"}</span> <span className="text-[var(--faint)]">{e.name ? `· ${e.name.slice(0, 32)}` : ""}</span>
                        <br />
                        <span className="text-[12px] text-[var(--faint)]">{shortAddress(e.token)}</span>
                      </Link>
                    </td>
                    <td className={e.flags ? "text-[var(--orange)]" : ""}>{e.flags}</td>
                    <td>{e.notes}</td>
                    <td>{e.na}</td>
                    <td>#{e.block.toLocaleString("en-US")}</td>
                    <td className="whitespace-nowrap">{ago(e.checkedAt)}</td>
                    <td className="text-[12px] text-[var(--faint)]">{shortAddress(e.digest, 8, 6)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="h-anchored">
        <h2 id="h-anchored" className="disp h-sm">
          Anchored on chain
        </h2>
        {data?.ledger?.live ? (
          anchored.length ? (
            <ul className="mt-6 grid gap-3" data-testid="feed-anchored">
              {anchored.slice(0, 30).map((a) => (
                <li key={a.id} className="panel grid grid-cols-1 gap-1 text-[13.5px] sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:gap-5">
                  <Link href={`/ledger/${a.id}`} className="px text-[var(--orange)] underline">
                    #{a.id}
                  </Link>
                  <span className="min-w-0 truncate">
                    <Link href={`/report/${a.token}`} className="text-white hover:text-[var(--orange)]">
                      {shortAddress(a.token)}
                    </Link>{" "}
                    v{a.version} · data block #{a.dataBlock.toLocaleString("en-US")} · by{" "}
                    <a href={explorerAddress(a.author)} target="_blank" rel="noreferrer" className="underline">
                      {shortAddress(a.author)}
                    </a>
                    {a.retracted ? " · retracted" : a.supersededBy ? ` · replaced by #${a.supersededBy}` : ""}
                  </span>
                  <a className="chip" href={explorerTx(a.tx)} target="_blank" rel="noreferrer">
                    tx
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-[var(--muted)]">No report has been anchored yet. Open any report and use &quot;Anchor this report&quot;.</p>
          )
        ) : !data ? (
          <p className="mt-4 text-[var(--muted)]">{error ?? "Reading the ledger…"}</p>
        ) : ledgerLive() ? (
          <p className="mt-4 text-[var(--muted)]">The ledger could not be read right now. Try again in a minute.</p>
        ) : (
          <p className="mt-4 text-[var(--muted)]">FluvReportLedger is not deployed yet, so nothing is anchored. Reports work without it.</p>
        )}
      </section>
    </div>
  );
}
