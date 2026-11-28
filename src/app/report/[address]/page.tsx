import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReportView } from "@/components/report/ReportView";
import { isAddress, shortAddress } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ address: string }> }): Promise<Metadata> {
  const { address } = await params;
  return pageMeta({
    path: `/report/${address.toLowerCase()}`,
    title: `Evidence report ${shortAddress(address)} | Fluv`,
    description: `Evidence report for ${address} on Robinhood Chain: market, contract, holders and risk indicators with sources and check times.`,
    noindex: true,
  });
}

export default async function ReportPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isAddress(address)) notFound();
  return (
    <div className="wrap pb-24 pt-32 sm:pt-36">
      <ReportView address={address.toLowerCase()} />
    </div>
  );
}
