import { sealReport } from "./rules";
import { isSourceUrl, isWebUrl } from "./urls";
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

export { isSourceUrl, isWebUrl };

const STATUSES = new Set(["ok", "flag", "note", "clear", "na"]);
const optText = (x: unknown) => x === undefined || typeof x === "string";

/**
 * Shape check before a JSON from storage or from a visitor's file is used as a report. Strict on everything that ends up in an
 * attribute (source URLs and links must be http(s); "rpc:<method>" sources are text only); every other string is rendered as text.
 */
export function looksLikeReport(v: unknown): v is TokenReport {
  const r = v as TokenReport | null;
  return Boolean(
    r &&
      typeof r === "object" &&
      typeof r.token === "string" &&
      /^0x[0-9a-fA-F]{40}$/.test(r.token) &&
      Number.isSafeInteger(r.chainId) &&
      Number.isSafeInteger(r.block) &&
      Array.isArray(r.lines) &&
      r.lines.length <= 500 &&
      r.lines.every(
        (l) =>
          l &&
          typeof l.id === "string" &&
          typeof l.label === "string" &&
          typeof l.value === "string" &&
          [1, 2, 3, 4, 5].includes(l.section) &&
          STATUSES.has(l.status) &&
          Number.isSafeInteger(l.checkedAt) &&
          l.source &&
          typeof l.source.label === "string" &&
          isSourceUrl(l.source.url) &&
          optText(l.reason) &&
          (l.href === undefined || isWebUrl(l.href)),
      ),
  );
}
