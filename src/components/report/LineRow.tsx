import { isWebUrl } from "@/lib/report/urls";
import type { Line } from "@/lib/report/types";

const STATUS_TEXT = { ok: "Read", flag: "Flag", note: "Note", clear: "Clear", na: "N/A" } as const;

export function timeOf(unix: number) {
  return new Date(unix * 1000).toISOString().slice(11, 19) + " UTC";
}

/** Where a source chip points: a real URL, or for chain reads the method name (no link). */
export function SourceChip({ source }: { source: Line["source"] }) {
  // Only http(s) becomes a link; anything else (rpc:<method>, or an unexpected scheme) is shown as text.
  return isWebUrl(source.url) ? (
    <a className="chip" href={source.url} target="_blank" rel="noreferrer" title={source.url}>
      {source.label}
    </a>
  ) : (
    <span className="chip" title={source.url.replace(/^rpc:/, "JSON-RPC ")}>
      {source.label}
    </span>
  );
}

export function StatusBadge({ status }: { status: Line["status"] }) {
  return <span className={`st ${status}`}>{STATUS_TEXT[status]}</span>;
}

/** One evidence line: label, value, status, source chip, check time, and the reason when there is one. */
export function LineRow({ line, compact = false }: { line: Line; compact?: boolean }) {
  return (
    <div className="rline" data-testid={`line-${line.id}`} data-status={line.status}>
      <div className="lab flex items-center gap-2">
        <StatusBadge status={line.status} />
        <span>{line.label}</span>
      </div>
      <div className="val">
        {isWebUrl(line.href) ? (
          <a href={line.href} target="_blank" rel="noreferrer" className="underline decoration-[var(--panel-3)] underline-offset-4 hover:decoration-[var(--orange)]">
            {line.value}
          </a>
        ) : (
          line.value
        )}
      </div>
      <div className="src">
        <SourceChip source={line.source} />
        {compact ? null : <span className="chip time">{timeOf(line.checkedAt)}</span>}
      </div>
      {line.reason && !compact ? <p className="why">{line.reason}</p> : null}
    </div>
  );
}
