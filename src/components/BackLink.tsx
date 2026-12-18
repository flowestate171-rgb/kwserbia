import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** Pill that takes the user one level back, e.g. from Nalog to the search page. */
export function BackLink({ href = "/", children = "Nazad na pretrage" }: { href?: string; children?: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-semibold text-muted shadow-[0_0_0_1px_rgb(26_29_35/0.08)] transition hover:text-ink"
    >
      <ArrowLeft size={15} /> {children}
    </Link>
  );
}
