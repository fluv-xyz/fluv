"use client";

import { useJson } from "@/lib/useJson";

export type ChainFacts = {
  block: number | null;
  time: number | null;
  blockSeconds: number | null;
  gasPriceWei: string | null;
  ethUsd: { price: number; updatedAt: number; feed: string } | null;
  baseFees: { block: number; wei: string }[];
  lensCode: boolean | null;
  ledgerCode: boolean | null;
  usdg: { address: string; hasCode: boolean; supply: string | null } | null;
  config?: { explorerKey: boolean; model: string | null };
  readAt: number;
};

/** Live chain facts from /api/chain (relay-backed, cached 10 s at the edge), refreshed every 20 s while the tab is visible. */
export function useChain() {
  return useJson<ChainFacts>("/api/chain", 20_000);
}

export function gwei(wei: string | null | undefined): string {
  if (!wei) return "—";
  const g = Number(BigInt(wei)) / 1e9;
  return g < 0.01 ? g.toFixed(4) : g.toFixed(3);
}
