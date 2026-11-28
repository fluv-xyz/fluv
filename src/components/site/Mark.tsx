/*
 * Fluv mark: public/brand/mark.webp, the owner's cream pixel "F" (FLUV.png, trimmed by referensi/tools/apply-owner-assets.mjs).
 * One colour on a transparent ground, already light for this dark site, so it is shown as a plain <img> (its own colour), not a
 * mask. Bump ?v= when the file changes. Plain <img>, not next/image, so small sizes never render blank.
 */
const MARK_SRC = "/brand/mark.webp?v=75718ee3";

export function MarkGlyph({ size = 26 }: { size?: number }) {
  return <img src={MARK_SRC} alt="" width={size} height={size} style={{ width: size, height: size, objectFit: "contain" }} data-testid="brand-mark" aria-hidden="true" />;
}

/** Mark + pixel wordmark. */
export function Wordmark({ size = 16 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      <MarkGlyph size={Math.round(size * 2)} />
      <span>FLUV</span>
    </span>
  );
}
