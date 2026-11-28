"use client";

import Link from "next/link";
import { useState } from "react";
import { explorerAddress, explorerBlock, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS, LEDGER_NAME } from "@/config/contracts";
import { looksLikeReport, matchAnchored, type SealMatch } from "@/lib/report/anchorMatch";
import type { TokenReport } from "@/lib/report/types";
import type { AnchoredView } from "@/lib/server/anchored";
import { Report } from "@/components/report/ReportView";

const yes = (b: boolean) => (b ? "yes" : "no");

/*
 * /ledger/<id>: the record on FluvReportLedger and the report it seals. The digest and the sources root are recomputed from
 * the report's lines in this page (server render and again in the browser) and compared with the record. When the site does
 * not hold the JSON, a visitor can load a downloaded copy; it is checked the same way, in the browser only.
 */
export function AnchoredReportView({ view }: { view: AnchoredView }) {
  const rec = view.record;
  const [file, setFile] = useState<{ report: TokenReport; match: SealMatch } | null>(null);
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  const report = view.report ?? file?.report ?? null;
  const match = report ? matchAnchored(report, rec) : null;

  const onFile = async (f: File | undefined) => {
    setFileMsg(null);
    setFile(null);
    if (!f) return;
    if (f.size > 2_000_000) return setFileMsg("That file is too large to be a report JSON.");
    try {
      const v = JSON.parse(await f.text()) as unknown;
      if (!looksLikeReport(v)) return setFileMsg("That file is not a Fluv report JSON.");
      const m = matchAnchored(v, rec);
      if (!m.all) return setFileMsg(`This file does not match report #${rec.id}: digest ${yes(m.digest)}, sources root ${yes(m.sourcesRoot)}, token ${yes(m.token)}, block ${yes(m.block)}.`);
      setFile({ report: v, match: m });
    } catch {
      setFileMsg("That file could not be read as JSON.");
    }
  };

  return (
    <div className="grid grid-cols-1 gap-10" data-testid="anchored">
      <div className="panel grid grid-cols-1 gap-3 text-[13.5px]" data-testid="anchored-record">
        <p className="kick">
          {LEDGER_NAME} · report #{rec.id} · v{rec.version}
        </p>
        <p>
          Token{" "}
          <a className="underline" href={explorerAddress(rec.token)} target="_blank" rel="noreferrer">
            {rec.token}
          </a>{" "}
          · author{" "}
          <a className="underline" href={explorerAddress(rec.author)} target="_blank" rel="noreferrer">
            {shortAddress(rec.author)}
          </a>{" "}
          · data block{" "}
          <a className="underline" href={explorerBlock(rec.dataBlock)} target="_blank" rel="noreferrer">
            #{rec.dataBlock.toLocaleString("en-US")}
          </a>
          {rec.tx ? (
            <>
              {" "}
              ·{" "}
              <a className="underline" href={explorerTx(rec.tx)} target="_blank" rel="noreferrer">
                anchor tx
              </a>
            </>
          ) : null}
        </p>
        <p>
          Status:{" "}
          {rec.retracted ? (
            "retracted by its author"
          ) : rec.supersededBy ? (
            <>
              replaced by{" "}
              <Link className="underline" href={`/ledger/${rec.supersededBy}`}>
                #{rec.supersededBy}
              </Link>{" "}
              (this record stays on chain)
            </>
          ) : (
            "current"
          )}
          {rec.previous ? (
            <>
              {" "}
              · previous version{" "}
              <Link className="underline" href={`/ledger/${rec.previous}`}>
                #{rec.previous}
              </Link>
            </>
          ) : null}
        </p>
        <p className="break-all">
          <span className="text-[var(--faint)]">Digest on chain </span>
          {rec.digest}
        </p>
        <p className="break-all">
          <span className="text-[var(--faint)]">Sources root on chain </span>
          {rec.sourcesRoot}
        </p>
        {match ? (
          <div className={match.all ? "text-[var(--teal)]" : "text-[var(--red)]"} data-testid="anchored-match">
            <p>
              Digest matches the ledger: <strong data-testid="anchored-digest-match">{yes(match.digest)}</strong> · sources root matches: <strong>{yes(match.sourcesRoot)}</strong>
            </p>
            <p className="small mt-1">
              Recomputed from the {report!.lines.length} lines below{file ? " of your file, in your browser" : ""}, against getReport({rec.id}) read from{" "}
              <a className="underline" href={explorerAddress(CONTRACTS.ledger)} target="_blank" rel="noreferrer">
                {shortAddress(CONTRACTS.ledger)}
              </a>
              {view.report ? ". The JSON is the one this site served when the report was built." : "."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3" data-testid="anchored-missing">
            <p className="text-[var(--amber)]">Report lines: not held by this site.</p>
            <p className="text-[var(--muted)]">{view.missing}</p>
            <p className="text-[var(--muted)]">
              The record above stays valid on chain. If you saved this report with &quot;Download JSON&quot;, load it here: the digest and root are recomputed in your browser, nothing is uploaded.
            </p>
            <input type="file" accept="application/json,.json" className="text-[13px]" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Report JSON file" />
            {fileMsg ? <p className="text-[13px] text-[var(--red)]">{fileMsg}</p> : null}
          </div>
        )}
        <p className="small">
          <Link className="underline" href={`/report/${rec.token}`}>
            Build a new report for this token
          </Link>{" "}
          (a new read at the current block, with its own digest).
        </p>
      </div>
      {report && match?.all ? <Report r={report} anchoredId={rec.id} /> : null}
    </div>
  );
}
