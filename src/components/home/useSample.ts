"use client";

import { useEffect, useState } from "react";
import { HOME_SAMPLE } from "@/config/presets";
import type { TokenReport } from "@/lib/report/types";

/* One live report for the home page's four example frames: fetched once per page view, shared by every frame. */
let pending: Promise<TokenReport | null> | null = null;

export function useSample() {
  const [r, setR] = useState<TokenReport | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    pending ??= fetch(`/api/report?address=${HOME_SAMPLE.address}`)
      .then((res) => (res.ok ? (res.json() as Promise<TokenReport>) : null))
      .catch(() => null);
    let dead = false;
    pending.then((v) => {
      if (dead) return;
      if (v) setR(v);
      else {
        setFailed(true);
        pending = null;
      }
    });
    return () => {
      dead = true;
    };
  }, []);
  return { report: r, failed };
}
