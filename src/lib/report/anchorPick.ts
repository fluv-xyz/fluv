/*
 * Which anchored version should a fresh report page point to for line proofs? Only a version whose JSON this site holds
 * (/api/ledger `held`) can be opened and proven line by line, so the link goes there and nowhere else.
 */

export type AnchorRow = { id: number; supersededBy: number; retracted: boolean; held?: boolean };

export type AnchorPick<T extends AnchorRow> = {
  /** The current version for this token (not replaced, not retracted), held or not. */
  latest: T | null;
  /** The newest version whose lines this site holds (not retracted); null when none is held. */
  provable: T | null;
};

export function pickProvableAnchor<T extends AnchorRow>(rows: readonly T[]): AnchorPick<T> {
  const live = rows.filter((a) => !a.retracted).slice().sort((a, b) => b.id - a.id);
  const latest = live.find((a) => !a.supersededBy) ?? null;
  const provable = live.find((a) => a.held === true) ?? null;
  return { latest, provable };
}
