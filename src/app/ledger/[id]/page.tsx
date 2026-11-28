import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { allowPublic } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { AnchoredReportView } from "@/components/report/AnchoredReportView";
import { loadAnchored } from "@/lib/server/anchored";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return pageMeta({
    path: `/ledger/${id}`,
    title: `Anchored report #${id} | Fluv`,
    description: `Report #${id} on FluvReportLedger: the record on Robinhood Chain, the report lines it seals, a live digest check and a free on-chain proof of any line.`,
    noindex: true,
  });
}

/* One anchored report: the record read from the chain now, its JSON when this site holds it, and the digest recomputed from its lines. */
export default async function AnchoredPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9][0-9]{0,8}$/.test(id)) notFound();
  // Same limit as GET /api/ledger/<id>: the page does the same chain reads.
  const request = new Request("http://page.local/ledger", { headers: new Headers(await headers()) });
  if (!(await allowPublic(getStore(), request, "ledger-id", 30, 900)))
    return (
      <div className="wrap pb-24 pt-32 sm:pt-36">
        <div className="panel">
          <p className="text-[var(--red)]">Too many requests. Slow down a little and reload in a minute.</p>
        </div>
      </div>
    );
  let view: Awaited<ReturnType<typeof loadAnchored>> = null;
  let failed = false;
  try {
    view = await loadAnchored(Number(id));
  } catch {
    failed = true;
  }
  if (!view && !failed) notFound();
  return (
    <div className="wrap pb-24 pt-32 sm:pt-36">
      {view ? (
        <AnchoredReportView view={JSON.parse(JSON.stringify(view, (_, v) => (typeof v === "bigint" ? v.toString() : v)))} />
      ) : (
        <div className="panel">
          <p className="text-[var(--red)]">The chain could not be reached, so report #{id} could not be read. Try again in a minute.</p>
        </div>
      )}
    </div>
  );
}
