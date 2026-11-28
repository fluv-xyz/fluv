"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CHAIN, explorerBlock, explorerToken, shortAddress } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { LEDGER_ABI } from "@/lib/abi";
import { read } from "@/lib/client";
import { useJson } from "@/lib/useJson";
import type { LedgerView } from "@/lib/server/ledger";
import { pickProvableAnchor } from "@/lib/report/anchorPick";
import { leafOf, merkleProof, verifyProof, textHash } from "@/lib/report/merkle";
import { SECTION_NAMES, type SectionId, type TokenReport } from "@/lib/report/types";
import { LineRow, timeOf, StatusBadge } from "@/components/report/LineRow";
import { AnchorPanel } from "@/components/report/AnchorPanel";
import { CopyChip } from "@/components/site/CaCopy";
import { CheckBox } from "@/components/report/CheckBox";
import { PixelIcon } from "@/components/site/PixelIcon";

const ORDER: SectionId[] = [5, 1, 2, 3, 4];
const ANCHOR: Record<SectionId, string> = { 1: "market", 2: "contract", 3: "holders", 4: "risk", 5: "identity" };

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ok"; report: TokenReport & { cached?: boolean } };

/** The evidence report for one token: fetched from /api/report, every line with its source chip and check time. */
export function ReportView({ address }: { address: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let dead = false;
    setState({ kind: "loading" });
    fetch(`/api/report?address=${address}`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (dead) return;
        if (!res.ok || !body || body.error) setState({ kind: "error", message: body?.error ?? `The report could not be built (HTTP ${res.status}).` });
        else setState({ kind: "ok", report: body });
      })
      .catch(() => !dead && setState({ kind: "error", message: "Network error." }));
    return () => {
      dead = true;
    };
  }, [address, nonce]);

  if (state.kind === "loading")
    return (
      <div className="pframe" data-testid="report-loading">
        <div className="screen flicker grid min-h-[320px] place-items-center p-10">
          <span className="sweep" aria-hidden="true" />
          <div className="relative z-[1] text-center">
            <p className="px text-[var(--orange)]">Reading {shortAddress(address)}</p>
            <p className="mt-3 text-[13px] text-[var(--muted)]">
              Pinning a block, reading the code, three upgrade slots, the lens, two market APIs and the explorer…<span className="caret" />
            </p>
          </div>
        </div>
      </div>
    );
  if (state.kind === "error")
    return (
      <div className="panel grid grid-cols-1 gap-4" data-testid="report-error">
        <p className="text-[var(--red)]">{state.message}</p>
        <button type="button" className="pbtn justify-self-start" onClick={() => setNonce((n) => n + 1)}>
          Try again
        </button>
      </div>
    );
  return <Report r={state.report} />;
}

/** `anchoredId` set = this is the JSON of an anchored report (/ledger/<id>): no anchor panel, line proof pre-filled with the id. */
export function Report({ r, anchoredId }: { r: TokenReport & { cached?: boolean }; anchoredId?: number }) {
  const na = r.lines.filter((l) => l.status === "na");
  const download = useMemo(() => URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: "application/json" })), [r]);
  useEffect(() => () => URL.revokeObjectURL(download), [download]);
  return (
    <div className="grid grid-cols-1 gap-8" data-testid="report">
      {/* header */}
      <div className="grid grid-cols-1 gap-5 border-b border-[var(--line)] pb-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div>
          <p className="kick">
            {anchoredId ? `Anchored report #${anchoredId} · as built at block ${r.block.toLocaleString("en-US")}` : `Evidence report · ${r.isContract ? "token contract" : "no contract"}`}
          </p>
          <h1 className="disp h-lg mt-4 break-words" data-testid="report-title">
            {r.name ?? "Unnamed contract"} {r.symbol ? <span className="text-[var(--orange)]">({r.symbol})</span> : null}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
            <CopyChip value={r.token} head={10} tail={8} />
            <a className="chip" href={explorerToken(r.token)} target="_blank" rel="noreferrer">
              Explorer
            </a>
            <a className="chip" href={explorerBlock(r.block)} target="_blank" rel="noreferrer" data-testid="report-block">
              Block #{r.block.toLocaleString("en-US")}
            </a>
            <span className="chip time">Checked {new Date(r.checkedAt * 1000).toISOString().replace("T", " ").slice(0, 19)} UTC</span>
            <span className="chip time">{r.lensMode === "deployed" ? "Lens: deployed FluvLens" : r.lensMode === "override" ? "Lens: code in eth_call override" : "Lens: unavailable"}</span>
            {r.cached && !anchoredId ? <span className="chip time">Served from the 60 s cache</span> : null}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-2 text-center" data-testid="report-counts">
          {(["flag", "note", "clear", "na"] as const).map((k) => (
            <div key={k} className="grid grid-cols-1 gap-2 bg-[var(--panel)] px-3 py-3">
              <span className="disp text-[34px] leading-none">{r.counts[k]}</span>
              <StatusBadge status={k} />
            </div>
          ))}
        </div>
      </div>

      {/* summary */}
      <div className="pframe or">
        <div className="bg-[var(--panel)] p-5 sm:p-7">
          <p className="flex flex-wrap items-center gap-3">
            <span className="kick">Summary</span>
            <span className="tagx" data-testid="summary-by">
              {r.summary.by === "rules" ? "Rule-based summary, no model configured" : `Written by ${r.summary.by}`}
            </span>
          </p>
          <p className="mt-4 text-[16px] leading-relaxed text-white" data-testid="summary-text">
            {r.summary.text}
          </p>
          {r.summary.fallbackReason && r.summary.by === "rules" ? <p className="small mt-3">{r.summary.fallbackReason}</p> : null}
          <p className="small mt-3">The statuses and facts below are computed by plain code. A model, when configured, may only reword them; its text is checked against the facts and refused if it adds any.</p>
        </div>
      </div>

      {/* sections */}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav className="hidden lg:block" aria-label="Report sections">
          <ol className="sticky top-28 grid gap-3 px text-[14px]">
            {ORDER.map((s) => (
              <li key={s}>
                <a href={`#${ANCHOR[s]}`} className="hover:text-[var(--orange)]">
                  {SECTION_NAMES[s]}
                </a>
              </li>
            ))}
            <li>
              <a href="#not-available" className="hover:text-[var(--orange)]">
                Not available ({na.length})
              </a>
            </li>
            <li>
              <a href="#seal" className="hover:text-[var(--orange)]">
                Digest &amp; anchor
              </a>
            </li>
          </ol>
        </nav>
        <div className="grid min-w-0 grid-cols-1 gap-10">
          {ORDER.map((s) => {
            const lines = r.lines.filter((l) => l.section === s);
            if (!lines.length) return null;
            return (
              <section key={s} id={ANCHOR[s]} className="scroll-mt-28" aria-labelledby={`h-${ANCHOR[s]}`}>
                <h2 id={`h-${ANCHOR[s]}`} className="disp h-sm">
                  {SECTION_NAMES[s]}
                </h2>
                <div className="mt-3" data-rows="">
                  {lines.map((l) => (
                    <LineRow key={l.id} line={l} />
                  ))}
                </div>
              </section>
            );
          })}

          <section id="not-available" className="scroll-mt-28">
            <h2 className="disp h-sm">Not available ({na.length})</h2>
            {na.length ? (
              <ul className="mt-4 grid gap-2 text-[14px]">
                {na.map((l) => (
                  <li key={l.id} className="border-l-2 border-dashed border-[var(--dim)] pl-3">
                    <span className="text-white">{l.label}</span>: <span className="text-[var(--faint)]">{l.reason ?? "The source did not answer."}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small mt-3">Every listed source answered for this token. That still is not everything: see what Fluv never checks on the method page.</p>
            )}
          </section>

          <section aria-labelledby="h-log">
            <h2 id="h-log" className="disp h-sm">
              Read log
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="tbl" data-testid="read-log">
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>What</th>
                    <th>Time</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {r.readLog.map((x, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap">{x.source}</td>
                      <td>{x.what}</td>
                      <td className="whitespace-nowrap">{x.ms} ms</td>
                      <td className={x.ok ? "text-[var(--teal)]" : "text-[var(--amber)]"}>{x.ok ? "ok" : x.note ?? "failed"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="seal" className="scroll-mt-28 grid gap-5" aria-labelledby="h-seal">
            <h2 id="h-seal" className="disp h-sm">
              Digest &amp; anchor
            </h2>
            <div className="panel grid grid-cols-1 gap-3 text-[13px]">
              <p className="break-all">
                <span className="text-[var(--faint)]">Report digest </span>
                <span data-testid="report-digest">{r.digest}</span>
              </p>
              <p className="break-all">
                <span className="text-[var(--faint)]">Sources root ({r.lines.length} lines) </span>
                <span data-testid="report-root">{r.sourcesRoot}</span>
              </p>
              <p className="small">The digest covers every line exactly as shown (no summary text). The sources root is a Merkle root of one leaf per line; any single line can be proven against it below.</p>
              <a className="pbtn dark sm justify-self-start" href={download} download={`fluv-report-${r.symbol ?? "token"}-${r.block}.json`}>
                <PixelIcon name="doc" size={14} /> Download JSON
              </a>
            </div>
            {anchoredId ? null : <AnchorPanel report={r} />}
            <LineVerify r={r} anchoredId={anchoredId} />
          </section>
        </div>
      </div>

      <div className="panel">
        <p className="kick">Check another token</p>
        <div className="mt-4">
          <CheckBox compact />
        </div>
      </div>
    </div>
  );
}

/** Proof of one line against the sources root: local check always; on-chain verifyLine (a free read, no wallet) against an anchored id. */
function LineVerify({ r, anchoredId }: { r: TokenReport; anchoredId?: number }) {
  const [idx, setIdx] = useState(0);
  const [typed, setTyped] = useState<string | null>(null);
  const [chain, setChain] = useState<string | null>(null);
  // On a fresh read, look up this token's anchors: is this exact report anchored, and which version is current?
  const { data: led } = useJson<LedgerView>(!anchoredId && ledgerLive() ? `/api/ledger?token=${r.token}` : null, 0);
  const anchors = led?.reports ?? [];
  const same = anchors.find((a) => a.digest.toLowerCase() === r.digest.toLowerCase() && !a.retracted) ?? null;
  const { latest, provable } = pickProvableAnchor(anchors);
  const id = typed ?? (anchoredId ? String(anchoredId) : same ? String(same.id) : "");
  const leaves = useMemo(() => r.lines.map((l) => leafOf(l.section, l.id, l.value, l.source.url, l.checkedAt)), [r]);
  const l = r.lines[idx];
  const proof = merkleProof(leaves, idx);
  const local = verifyProof(proof, r.sourcesRoot, leaves[idx]);
  const onChain = async () => {
    setChain("Asking the ledger…");
    try {
      const ok = await read<boolean>({
        to: CONTRACTS.ledger,
        abi: LEDGER_ABI,
        fn: "verifyLine",
        args: [BigInt(id || "0"), l.section, textHash(l.id), textHash(l.value), textHash(l.source.url), BigInt(l.checkedAt), proof],
      });
      const other = !anchoredId ? anchors.find((a) => String(a.id) === id && a.digest.toLowerCase() !== r.digest.toLowerCase()) : undefined;
      setChain(
        ok
          ? `verifyLine(#${id}) = true: this line is part of anchored report #${id}.`
          : other
            ? `verifyLine(#${id}) = false: report #${id} was built at block ${other.dataBlock.toLocaleString("en-US")}, and this page is a newer read. Open /ledger/${id} to prove its lines.`
            : `verifyLine(#${id}) = false: not part of that report.`,
      );
    } catch {
      setChain("The ledger could not be read.");
    }
  };
  return (
    <div className="panel grid grid-cols-1 gap-3" data-testid="line-verify">
      <p className="kick">Prove one line</p>
      <label className="small" htmlFor="line-pick">
        Line
      </label>
      <select id="line-pick" className="field h-11" value={idx} onChange={(e) => setIdx(Number(e.target.value))}>
        {r.lines.map((x, i) => (
          <option key={x.id} value={i}>
            {SECTION_NAMES[x.section]} · {x.label}
          </option>
        ))}
      </select>
      <p className="break-all text-[12.5px] text-[var(--muted)]">
        leaf = keccak256(keccak256(abi.encode({l.section}, keccak256(&quot;{l.id}&quot;), keccak256(&quot;{l.value}&quot;), keccak256(&quot;{l.source.url}&quot;), {l.checkedAt}))) = {leaves[idx]}
      </p>
      <p className="break-all text-[12.5px] text-[var(--faint)]">proof: [{proof.map((p) => shortAddress(p, 8, 6)).join(", ")}]</p>
      <p className={local ? "text-[var(--teal)]" : "text-[var(--red)]"} data-testid="line-local">
        {local ? "Local check: this line folds to the sources root." : "Local check failed."} Checked at {timeOf(l.checkedAt)}.
      </p>
      {ledgerLive() && !anchoredId && led ? (
        same ? (
          <p className="text-[13px] text-[var(--teal)]" data-testid="line-anchored-same">
            This exact report is anchored as #{same.id}: the id is filled in below.
          </p>
        ) : latest ? (
          <p className="text-[13px] text-[var(--muted)]" data-testid="line-anchored-latest">
            This page is a new read at block {r.block.toLocaleString("en-US")}, so its lines are not in any anchor yet. Latest anchored version for this token: #{latest.id} at block{" "}
            {latest.dataBlock.toLocaleString("en-US")}.{" "}
            {provable && provable.id === latest.id ? (
              <>
                <Link href={`/ledger/${latest.id}`} className="underline">
                  Open #{latest.id} to verify its lines
                </Link>
                .
              </>
            ) : provable ? (
              <>
                Its lines are not held by this site.{" "}
                <Link href={`/ledger/${provable.id}`} className="underline">
                  Open #{provable.id}
                </Link>{" "}
                (an earlier version, block {provable.dataBlock.toLocaleString("en-US")}) to verify lines of a held report.
              </>
            ) : (
              <span data-testid="line-anchored-not-held">Anchored as #{latest.id}; its lines are not held by this site.</span>
            )}
          </p>
        ) : (
          <p className="small">This token has no anchored report yet, so there is no id to verify against.</p>
        )
      ) : null}
      {ledgerLive() ? (
        <div className="flex flex-wrap items-center gap-3">
          <input className="field h-10 w-40" placeholder="report id" value={id} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))} aria-label="Anchored report id" data-testid="line-id" />
          <button type="button" className="pbtn dark sm" onClick={onChain} disabled={!id} data-testid="line-verify-chain">
            Verify on chain
          </button>
          {chain ? (
            <span className="text-[13px] text-[var(--muted)]" data-testid="line-chain">
              {chain}
            </span>
          ) : null}
        </div>
      ) : (
        <p className="small">On-chain verifyLine becomes available once FluvReportLedger is deployed on {CHAIN.name}.</p>
      )}
      <Link href="/method#digest" className="small underline">
        How the digest and the proof are built
      </Link>
    </div>
  );
}
