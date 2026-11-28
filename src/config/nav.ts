import { BRAND } from "@/config/brand";

export const NAV = [
  { href: "/report", label: "Check a token" },
  { href: "/feed", label: "Feed" },
  { href: "/ledger", label: "Ledger" },
  { href: "/method", label: "Method" },
  { href: "/token", label: BRAND.symbol },
] as const;

/** Every public route, for the sitemap. */
export const ROUTES = ["/", "/report", "/feed", "/ledger", "/method", "/api-docs", "/token"] as const;
