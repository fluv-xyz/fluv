import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { DeployPanel } from "@/components/deploy/DeployPanel";

export const metadata: Metadata = { title: "Deploy", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// Owner tool, local only: on any public host this route is a 404.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export default async function DeployPage() {
  const host = (await headers()).get("host") ?? "";
  if (!LOCAL_HOST.test(host)) notFound();
  return (
    <>
      <PageHead kicker="Owner tool · localhost only" title="Deploy FluvLens and FluvReportLedger" lead="Two transactions from your own wallet. No constructor arguments, no admin." />
      <DeployPanel />
    </>
  );
}
