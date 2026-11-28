"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { encodeFunctionData } from "viem";
import { CHAIN, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS, LEDGER_NAME, ledgerLive } from "@/config/contracts";
import { LEDGER_ABI } from "@/lib/abi";
import { explain, read, waitForReceipt } from "@/lib/client";
import { reasonsOf } from "@/lib/report/bits";
import { REPORT_SCHEMA, type TokenReport } from "@/lib/report/types";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

/*
 * Anchor this report's digest on FluvReportLedger from the visitor's own wallet. If the same wallet already has an open
 * report for this token, the new one is published as its next version (supersede). checkAnchor / checkSupersede run as a
 * read first, so a refusal is explained before the wallet opens. Nothing is signed for the visitor.
 */
export function AnchorPanel({ report }: { report: TokenReport }) {
  const w = useWallet();
  const modal = useWalletModal();
  const [prev, setPrev] = useState<number>(0);
  const [reasons, setReasons] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [tx, setTx] = useState<string | null>(null);
  const [newId, setNewId] = useState<number | null>(null);
  const live = ledgerLive();
  const token = report.token as `0x${string}`;

  useEffect(() => {
    if (!live || !w.address) return;
    let dead = false;
    (async () => {
      try {
        const latest = Number(await read<bigint>({ to: CONTRACTS.ledger, abi: LEDGER_ABI, fn: "latestOf", args: [token, w.address] }));
        const bits =
          latest > 0
            ? await read<bigint>({ to: CONTRACTS.ledger, abi: LEDGER_ABI, fn: "checkSupersede", args: [w.address, BigInt(latest), BigInt(report.block), report.digest, report.sourcesRoot, REPORT_SCHEMA] })
            : await read<bigint>({ to: CONTRACTS.ledger, abi: LEDGER_ABI, fn: "checkAnchor", args: [w.address, token, BigInt(report.block), report.digest, report.sourcesRoot, REPORT_SCHEMA] });
        if (dead) return;
        setPrev(latest);
        setReasons(reasonsOf(bits));
      } catch (e) {
        if (!dead) setMsg(explain(e));
      }
    })();
    return () => {
      dead = true;
    };
  }, [live, w.address, token, report.block, report.digest, report.sourcesRoot]);

  if (!live)
    return (
      <div className="panel" data-testid="anchor-panel">
        <p className="kick">Anchor on chain</p>
        <p className="mt-3 text-[14px] text-[var(--muted)]">
          {LEDGER_NAME} is not deployed yet, so this report cannot be anchored today. The digest and sources root below are already final: once the ledger is live, anchoring them records that this exact report existed at block{" "}
          {report.block.toLocaleString("en-US")}.
        </p>
      </div>
    );

  const send = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const data =
        prev > 0
          ? encodeFunctionData({ abi: LEDGER_ABI, functionName: "supersede", args: [BigInt(prev), BigInt(report.block), report.digest, report.sourcesRoot, REPORT_SCHEMA] })
          : encodeFunctionData({ abi: LEDGER_ABI, functionName: "anchor", args: [token, BigInt(report.block), report.digest, report.sourcesRoot, REPORT_SCHEMA] });
      const hash = await w.sendTransaction({ to: CONTRACTS.ledger, data });
      setTx(hash);
      const r = await waitForReceipt(hash);
      setMsg(r.ok ? `Anchored in block ${r.blockNumber.toLocaleString("en-US")}.` : "The transaction reverted; nothing was recorded.");
      if (r.ok && w.address) {
        // The new id, then one read of /api/ledger/<id> so the site pins this report's JSON to it right away.
        const id = Number(await read<bigint>({ to: CONTRACTS.ledger, abi: LEDGER_ABI, fn: "latestOf", args: [token, w.address] }).catch(() => 0n));
        if (id > 0) {
          setNewId(id);
          await fetch(`/api/ledger/${id}`, { cache: "no-store" }).catch(() => undefined);
        }
      }
    } catch (e) {
      setMsg(explain(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel grid grid-cols-1 gap-3" data-testid="anchor-panel">
      <p className="kick">Anchor on chain</p>
      <p className="text-[14px] text-[var(--muted)]">
        Records on {LEDGER_NAME} ({shortAddress(CONTRACTS.ledger)}) that your wallet published this digest for block {report.block.toLocaleString("en-US")}. It costs gas in ETH on {CHAIN.name}. It is a public record of the report, not
        a judgement of the token.
      </p>
      {!w.address ? (
        <button type="button" className="pbtn or justify-self-start" onClick={() => modal.open()} data-testid="anchor-connect">
          Connect wallet to anchor
        </button>
      ) : !w.onChain ? (
        <button type="button" className="pbtn or justify-self-start" onClick={() => w.switchNetwork()}>
          Switch to {CHAIN.name}
        </button>
      ) : (
        <>
          {reasons && reasons.length ? (
            <ul className="grid grid-cols-1 gap-1 text-[13px] text-[var(--red)]" data-testid="anchor-reasons">
              {reasons.map((r) => (
                <li key={r}>✕ {r}</li>
              ))}
            </ul>
          ) : reasons ? (
            <p className="text-[13px] text-[var(--teal)]" data-testid="anchor-ok">
              Pre-check passed: the ledger would accept this {prev > 0 ? `as version 2+ of your report #${prev}` : "as a new report"}.
            </p>
          ) : null}
          <button type="button" className="pbtn or justify-self-start" disabled={busy || !reasons || reasons.length > 0} onClick={send} data-testid="anchor-send">
            {busy ? "Waiting for the wallet…" : prev > 0 ? "Publish as new version" : "Anchor this report"}
          </button>
        </>
      )}
      {tx ? (
        <a className="chip justify-self-start" href={explorerTx(tx)} target="_blank" rel="noreferrer" data-testid="anchor-tx">
          tx {shortAddress(tx, 10, 6)}
        </a>
      ) : null}
      {newId ? (
        <Link href={`/ledger/${newId}`} className="pbtn dark sm justify-self-start" data-testid="anchor-open">
          Open report #{newId} to prove its lines
        </Link>
      ) : null}
      {msg ? (
        <p className="text-[13px] text-[var(--muted)]" role="status" data-testid="anchor-msg">
          {msg}
        </p>
      ) : null}
    </div>
  );
}
