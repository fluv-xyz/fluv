/*
 * The evidence report. Every line carries its source and the time that source was read; anything Fluv could not read is a
 * line with status "na" plus a reason, never a guess. The digest and the Merkle root cover the lines exactly as shown.
 */

export const REPORT_SCHEMA = 1;

/** 1 market, 2 contract, 3 holders, 4 risk indicators, 5 identity (merkle `section` field). */
export type SectionId = 1 | 2 | 3 | 4 | 5;
export const SECTION_NAMES: Record<SectionId, string> = { 1: "Market", 2: "Contract", 3: "Holders", 4: "Risk indicators", 5: "Identity" };

/** ok = read and shown; flag = a risk indicator that fired; note = worth knowing; clear = indicator checked and not fired; na = not available. */
export type LineStatus = "ok" | "flag" | "note" | "clear" | "na";

export type Source = {
  /** Short label for the chip, e.g. "Robinhood Chain RPC", "DexScreener API". */
  label: string;
  /** Where a reader can check it: an explorer page, the API URL, or "rpc:<method>" for a chain read. */
  url: string;
};

export type Line = {
  /** Stable key, e.g. "market.liquidityUsd". */
  id: string;
  section: SectionId;
  label: string;
  /** The value exactly as shown (hashed into the leaf). */
  value: string;
  status: LineStatus;
  source: Source;
  /** Unix seconds when the source was read. */
  checkedAt: number;
  /** Why (for indicators and "not available"). Not hashed. */
  reason?: string;
  /** Link for the value itself (pool page, holder address). Not hashed. */
  href?: string;
};

export type ReadLog = { source: string; what: string; ms: number; ok: boolean; note?: string };

export type Summary = {
  text: string;
  /** "rules" = Fluv's rule-based summary; otherwise the model id that wrote the text. */
  by: string;
  /** When a model was asked but its text was refused (e.g. it added a number), why. */
  fallbackReason?: string;
};

export type TokenReport = {
  schema: number;
  token: string;
  chainId: number;
  /** Block all chain reads were pinned to. */
  block: number;
  blockTime: number;
  checkedAt: number;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  /** True when the address holds code. */
  isContract: boolean;
  lines: Line[];
  readLog: ReadLog[];
  summary: Summary;
  counts: { flag: number; note: number; clear: number; na: number; ok: number };
  digest: `0x${string}`;
  sourcesRoot: `0x${string}`;
  /** How the lens ran: the deployed FluvLens, or its code inside a state-override eth_call. */
  lensMode: "deployed" | "override" | "unavailable";
};

/** Short form kept in the feed. */
export type FeedEntry = {
  token: string;
  name: string | null;
  symbol: string | null;
  block: number;
  checkedAt: number;
  flags: number;
  notes: number;
  na: number;
  digest: string;
};
