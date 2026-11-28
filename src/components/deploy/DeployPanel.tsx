"use client";

import { useState } from "react";
import artifacts from "@/lib/contracts/artifacts.json";
import { CHAIN } from "@/config/brand";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { explain, waitForReceipt } from "@/lib/client";

/* Deploys FluvLens and FluvReportLedger from the owner's wallet and prints what to paste into src/config/contracts.ts. */
const NAMES = ["FluvLens", "FluvReportLedger"] as const;

export function DeployPanel() {
  const wallet = useWallet();
  const { open } = useWalletModal();
  const [out, setOut] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  async function deploy(name: (typeof NAMES)[number]) {
    setErr(null);
    setBusy(name);
    try {
      const hash = await wallet.sendTransaction({ data: artifacts.contracts[name].creation });
      const r = await waitForReceipt(hash, 300_000);
      if (!r.ok || !r.contractAddress) throw new Error("The deployment reverted.");
      const key = name === "FluvLens" ? "lens" : "ledger";
      setOut((o) => ({ ...o, [name]: `${key}: "${r.contractAddress}",\n${key}Block: ${r.blockNumber},\n// tx ${hash}` }));
    } catch (e) {
      setErr(explain(e));
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="wrap pb-28">
      <section className="panel grid max-w-[760px] gap-5">
        <p className="text-[14px] text-[var(--muted)]">
          Network {CHAIN.name} ({CHAIN.id}). Neither contract takes constructor arguments, holds funds or has an owner. Deploy order does not matter.
        </p>
        {!wallet.address ? (
          <button type="button" className="pbtn or justify-self-start" onClick={open}>
            Connect the owner wallet
          </button>
        ) : !wallet.onChain ? (
          <button type="button" className="pbtn or justify-self-start" onClick={wallet.switchNetwork}>
            Switch to {CHAIN.name}
          </button>
        ) : (
          NAMES.map((n) => (
            <div key={n} className="grid gap-2 border-t border-[var(--line)] pt-4">
              <p className="text-[13px] text-[var(--faint)]">
                {n}: creation code {(artifacts.contracts[n].creation.length - 2) / 2} bytes, sha256 {artifacts.contracts[n].sha256.slice(0, 16)}…
              </p>
              <button type="button" className="pbtn or justify-self-start" onClick={() => deploy(n)} disabled={busy !== null} data-testid={`deploy-${n}`}>
                {busy === n ? "Waiting for the receipt…" : `Deploy ${n}`}
              </button>
              {out[n] ? <pre className="overflow-x-auto bg-black p-4 text-[12.5px]">{out[n]}</pre> : null}
            </div>
          ))
        )}
        {err ? <p className="text-[var(--red)]">{err}</p> : null}
        <p className="text-[13px] text-[var(--faint)]">
          Then paste the lines into DEPLOYED in src/config/contracts.ts, run npm run verify-deployment, verify the source with the kit in referensi/explorer, and remove this page.
        </p>
      </section>
    </div>
  );
}
