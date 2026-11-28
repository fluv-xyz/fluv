import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { FeedApp } from "@/components/feed/FeedApp";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/feed", title: "Feed of checked tokens | Fluv", description: "Tokens checked on Fluv, newest first, with flag and note counts, and report digests anchored on Robinhood Chain." });

export default function FeedPage() {
  return (
    <>
      <PageHead kicker="Feed" title="Tokens checked, newest first." lead="Each row is a real report built on this site, with its block and digest. Open one to see every line and its source." />
      <div className="wrap pb-24">
        <FeedApp />
      </div>
    </>
  );
}
