import { sealReport } from "./rules";
import type { TokenReport } from "./types";

/*
 * Does a report JSON match a record on FluvReportLedger? The digest and the sources root are recomputed from the lines
 * (never read from the JSON's own digest fields), then compared with what the ledger holds. Pure, so it runs on the server
 * and in the browser (a visitor can check a downloaded file the same way).
 */

export type OnChainSeal = { token: string; dataBlock: number; digest: string; sourcesRoot: string };

export type SealMatch = {
  digest: boolean;
  sourcesRoot: boolean;
  token: boolean;
  block: boolean;
  /** All four match: this JSON is the anchored report, line for line. */
  all: boolean;
  recomputed: { digest: string; sourcesRoot: string };
};

export function matchAnchored(report: Pick<TokenReport, "token" | "chainId" | "block" | "lines">, rec: OnChainSeal): SealMatch {
  const seal = sealReport({ token: report.token, chainId: report.chainId, block: report.block }, report.lines);
  const digest = seal.digest.toLowerCase() === rec.digest.toLowerCase();
  const sourcesRoot = seal.sourcesRoot.toLowerCase() === rec.sourcesRoot.toLowerCase();
  const token = report.token.toLowerCase() === rec.token.toLowerCase();
  const block = Number(report.block) === Number(rec.dataBlock);
  return { digest, sourcesRoot, token, block, all: digest && sourcesRoot && token && block, recomputed: { digest: seal.digest, sourcesRoot: seal.sourcesRoot } };
}

/** Light shape check before a JSON from storage or from a visitor's file is used as a report. */
export function looksLikeReport(v: unknown): v is TokenReport {
  const r = v as TokenReport | null;
  return Boolean(
    r &&
      typeof r === "object" &&
      typeof r.token === "string" &&
      typeof r.chainId === "number" &&
      typeof r.block === "number" &&
      Array.isArray(r.lines) &&
      r.lines.every((l) => l && typeof l.id === "string" && typeof l.value === "string" && typeof l.section === "number" && typeof l.checkedAt === "number" && l.source && typeof l.source.url === "string"),
  );
}
