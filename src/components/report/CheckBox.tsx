"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PRESETS } from "@/config/presets";
import { PixelIcon } from "@/components/site/PixelIcon";

/* Address input + one-click presets. A valid 0x address opens /report/<address>; anything else gets a plain error. */
export function CheckBox({ initial = "", autoFocus = false, compact = false }: { initial?: string; autoFocus?: boolean; compact?: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const go = (addr: string) => {
    const a = addr.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(a)) {
      setErr("That is not a token address: 0x followed by 40 hex characters.");
      return;
    }
    setErr(null);
    router.push(`/report/${a.toLowerCase()}`);
  };
  return (
    <div className="grid grid-cols-1 gap-3" data-testid="check-box">
      <form
        className="flex flex-col gap-3 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          go(v);
        }}
      >
        <label htmlFor="token-address" className="sr-only">
          Token contract address on Robinhood Chain
        </label>
        <input
          id="token-address"
          className="field"
          placeholder="0x… token contract address on Robinhood Chain"
          value={v}
          onChange={(e) => setV(e.target.value)}
          autoFocus={autoFocus}
          spellCheck={false}
          autoComplete="off"
          data-testid="address-input"
        />
        <button type="submit" className="pbtn or h-12 shrink-0" data-testid="address-go">
          <PixelIcon name="lens" size={16} /> Check
        </button>
      </form>
      {err ? (
        <p className="text-[13px] text-[var(--red)]" role="alert">
          {err}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <span className="small">{compact ? "Try:" : "One click, no wallet:"}</span>
        {PRESETS.map((p) => (
          <button key={p.address} type="button" className="pbtn dark sm" onClick={() => go(p.address)} title={`${p.note} · ${p.address}`} data-testid={`preset-${p.label}`}>
            {p.label}
            {compact ? null : <span className="normal-case tracking-normal text-[var(--faint)]">{p.note}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
