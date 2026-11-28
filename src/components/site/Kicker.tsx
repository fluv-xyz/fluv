/** Badge for every feature: "Prototype" really runs here, "Concept" is not built, "Sample data" is not from a live source. */
export function Tag({ kind }: { kind: "proto" | "concept" | "sample" | "live" }) {
  const text = { proto: "Prototype", concept: "Concept", sample: "Sample data", live: "Live" }[kind];
  return <span className={`tagx ${kind}`}>{text}</span>;
}
