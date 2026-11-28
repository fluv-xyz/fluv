"use client";

import Link from "next/link";
import { useState } from "react";
import { CHAIN, explorerAddress, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS, LEDGER_NAME, ledgerLive } from "@/config/contracts";
import { useJson } from "@/lib/useJson";
import type { LedgerView } from "@/lib/server/ledger";

/** Every report anchored on FluvReportLedger, read from its events, with versions, retractions and the scan's coverage. */
export function LedgerApp() {
  const [token, setToken] = useState("");
  const q = /^0x[0-9a-fA-F]{40}$/.test(token) ? `?token=${token.toLowerCase()}` : "";
  const { data, error } = useJson<LedgerView>(ledgerLive() ? `/api/ledger${q}` : null, 30_000);
  if (!ledgerLive())
    return (
      <div className="panel grid grid-cols-1 gap-3" data-testid="ledger-empty">
        <p className="kick">Not deployed yet</p>
        <p className="text-[var(--muted)]">
          {LEDGER_NAME} goes live when the owner deploys it on {CHAIN.name}. Until then reports still work in full; only the on-chain anchor and verifyLine wait for it. The contract, its tests and the deploy steps are in the
          source.
        </p>
      </div>
    );
  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="panel grid grid-cols-1 gap-2 text-[13.5px]">
        <p>
          Contract{" "}
          <a className="underline" href={explorerAddress(CONTRACTS.ledger)} target="_blank" rel="noreferrer">
            {CONTRACTS.ledger}
          </a>
        </p>
        {data ? (
          <p className="small">
            Events read from block {data.fromBlock.toLocaleString("en-US")} to {data.toBlock.toLocaleString("en-US")}
            {data.missingBlocks ? `; ${data.missingBlocks.toLocaleString("en-US")} blocks could not be read (the node refused), so the list may be incomplete.` : "; no gaps."}
          </p>
        ) : null}
      </div>
      <input className="field" placeholder="Filter by token address (0x…)" value={token} onChange={(e) => setToken(e.target.value.trim())} aria-label="Filter by token" />
      {error && !data ? <p className="text-[var(--red)]">{error}</p> : null}
      {data && !data.reports.length ? <p className="text-[var(--muted)]">No anchored report{q ? " for this token" : ""} yet.</p> : null}
      {data?.reports.length ? (
        <div className="overflow-x-auto">
          <table className="tbl" data-testid="ledger-table">
            <thead>
              <tr>
                <th>Id</th>
                <th>Token</th>
                <th>Version</th>
                <th>Data block</th>
                <th>Author</th>
                <th>Status</th>
                <th>Digest</th>
                <th>Lines</th>
                <th>Tx</th>
              </tr>
            </thead>
            <tbody>
              {data.reports.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link href={`/ledger/${a.id}`} className="text-[var(--orange)] underline" data-testid={`ledger-open-${a.id}`}>
                      #{a.id}
                    </Link>
                  </td>
                  <td>{shortAddress(a.token)}</td>
                  <td>v{a.version}</td>
                  <td>#{a.dataBlock.toLocaleString("en-US")}</td>
                  <td>{shortAddress(a.author)}</td>
                  <td>{a.retracted ? "retracted" : a.supersededBy ? `replaced by #${a.supersededBy}` : "current"}</td>
                  <td className="text-[12px] text-[var(--faint)]">{shortAddress(a.digest, 8, 6)}</td>
                  <td className="whitespace-nowrap">
                    {a.held ? (
                      <Link href={`/ledger/${a.id}`} className="underline">
                        open + prove
                      </Link>
                    ) : (
                      <span className="text-[var(--faint)]" title="This site does not hold the JSON of this report; the record on chain stays valid.">
                        JSON not kept
                      </span>
                    )}
                  </td>
                  <td>
                    <a className="chip" href={explorerTx(a.tx)} target="_blank" rel="noreferrer">
                      tx
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
