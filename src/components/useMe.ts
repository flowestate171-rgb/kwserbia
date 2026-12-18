"use client";

import { useEffect, useState } from "react";

export interface Me {
  id: string;
  email: string;
  role: "agent" | "admin";
}

let cached: Promise<Me | null> | null = null;

/** The signed-in user and role, fetched once per page load. */
export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    cached ??= fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    cached.then(setMe);
  }, []);
  return me;
}
