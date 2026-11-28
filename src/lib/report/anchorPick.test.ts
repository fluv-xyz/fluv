import assert from "node:assert/strict";
import { test } from "node:test";
import { pickProvableAnchor } from "./anchorPick";

const row = (id: number, over: Partial<{ supersededBy: number; retracted: boolean; held: boolean }> = {}) => ({ id, supersededBy: 0, retracted: false, ...over });

test("latest version held: it is both the latest and the provable one", () => {
  const p = pickProvableAnchor([row(1, { supersededBy: 3 }), row(3, { held: true })]);
  assert.equal(p.latest?.id, 3);
  assert.equal(p.provable?.id, 3);
});

test("latest version not held: no link to it, the newest held version is offered instead", () => {
  const p = pickProvableAnchor([row(1, { supersededBy: 4, held: false }), row(2, { supersededBy: 4, held: true }), row(4, { held: false })]);
  assert.equal(p.latest?.id, 4);
  assert.equal(p.provable?.id, 2);
});

test("nothing held (the NVDA case today): latest is known, provable is null", () => {
  const p = pickProvableAnchor([row(2, { held: false })]);
  assert.equal(p.latest?.id, 2);
  assert.equal(p.provable, null);
});

test("a missing held flag counts as not held; retracted rows are never offered", () => {
  assert.equal(pickProvableAnchor([row(5)]).provable, null);
  const p = pickProvableAnchor([row(6, { retracted: true, held: true })]);
  assert.equal(p.latest, null);
  assert.equal(p.provable, null);
});
