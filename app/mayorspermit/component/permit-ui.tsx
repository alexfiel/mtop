"use client";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { PERMIT_STATUS_LABELS, type PermitStatus } from "@/lib/permit/rules";

const STATUS_STYLES: Record<string, string> = {
  CLEARANCES_PENDING: "border-amber-500/40 text-amber-700 bg-amber-500/10 dark:text-amber-400",
  FOR_PAYMENT: "border-blue-500/40 text-blue-700 bg-blue-500/10 dark:text-blue-400",
  PAID: "border-violet-500/40 text-violet-700 bg-violet-500/10 dark:text-violet-400",
  ACTIVE: "border-emerald-500/40 text-emerald-700 bg-emerald-500/10 dark:text-emerald-400",
  EXPIRED: "border-zinc-400/50 text-zinc-600 bg-zinc-500/10 dark:text-zinc-400",
  REVOKED: "border-red-500/40 text-red-700 bg-red-500/10 dark:text-red-400",
  CANCELLED: "border-zinc-400/50 text-zinc-500 bg-transparent line-through",
};

export function PermitStatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge variant="outline" className={cn("text-[11px] font-medium", STATUS_STYLES[status], className)}>
      {PERMIT_STATUS_LABELS[status as PermitStatus] ?? status}
    </Badge>
  );
}

const CLEARANCE_STYLES: Record<string, string> = {
  PENDING: "border-amber-500/40 text-amber-700 dark:text-amber-400",
  VERIFIED: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
  REJECTED: "border-red-500/40 text-red-700 dark:text-red-400",
};

export function ClearanceStatusBadge({ status, expired }: { status: string; expired?: boolean }) {
  if (expired) {
    return (
      <Badge variant="outline" className="text-[11px] border-red-500/40 text-red-700 dark:text-red-400">
        Expired
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className={cn("text-[11px]", CLEARANCE_STYLES[status])}>
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </Badge>
  );
}

export function formatDate(value: Date | string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" });
}

/** yyyy-mm-dd for <input type="date"> */
export function toDateInput(value: Date | string | null | undefined) {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatPeso(amount: number) {
  return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(amount);
}

export const nativeSelectClass =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30";
