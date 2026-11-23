import { Loader2 } from "lucide-react";
import type { RunStatus } from "@/lib/types";

const STYLES: Record<RunStatus, string> = {
  running: "bg-blue-50 text-blue-700",
  done: "bg-emerald-50 text-emerald-700",
  failed: "bg-red-50 text-red-700",
};
const LABELS: Record<RunStatus, string> = {
  running: "U toku",
  done: "Završeno",
  failed: "Greška",
};

export function StatusBadge({ status }: { status: RunStatus }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${STYLES[status]}`}
    >
      {status === "running" && <Loader2 size={10} className="animate-spin" />}
      {LABELS[status]}
    </span>
  );
}
