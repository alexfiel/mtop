"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, BadgeCheck, CheckCircle2, Circle, Loader2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  CANCELLABLE_STATUSES,
  evaluateClearances,
  type PermitStatus,
} from "@/lib/permit/rules";
import {
  assessPermit,
  cancelPermitApplication,
  getMayorsPermitFee,
  issuePermit,
  recordPermitPayment,
  revokePermit,
} from "../actions";
import type { PermitItem } from "../types";
import { ClearanceCard } from "./clearance-card";
import { PermitStatusBadge, formatDate, formatPeso, toDateInput } from "./permit-ui";

interface PermitDetailDialogProps {
  permit: PermitItem | null;
  onClose: () => void;
  onChanged: () => void | Promise<void>;
}

const STEPS: { key: PermitStatus; label: string }[] = [
  { key: "CLEARANCES_PENDING", label: "Clearances" },
  { key: "FOR_PAYMENT", label: "Payment" },
  { key: "PAID", label: "Issuance" },
  { key: "ACTIVE", label: "Active" },
];

function stepIndex(status: string) {
  if (["EXPIRED", "REVOKED"].includes(status)) return STEPS.length;
  const i = STEPS.findIndex((s) => s.key === status);
  return i === -1 ? -1 : i;
}

export function PermitDetailDialog({ permit, onClose, onChanged }: PermitDetailDialogProps) {
  return (
    <Dialog open={permit !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        {permit && <PermitDetail key={permit.id} permit={permit} onChanged={onChanged} />}
      </DialogContent>
    </Dialog>
  );
}

function PermitDetail({ permit, onChanged }: { permit: PermitItem; onChanged: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [fee, setFee] = useState<string>("");
  const [orNumber, setOrNumber] = useState("");
  const [paidAt, setPaidAt] = useState(() => toDateInput(new Date()));
  const [reason, setReason] = useState("");
  const [closing, setClosing] = useState<null | "cancel" | "revoke">(null);

  const evaluation = evaluateClearances(permit.clearances);
  const current = stepIndex(permit.status);
  const clearancesEditable = permit.status === "CLEARANCES_PENDING";

  useEffect(() => {
    if (permit.status !== "CLEARANCES_PENDING") return;
    let alive = true;
    getMayorsPermitFee(permit.applicationType)
      .then((amount) => alive && setFee(String(amount)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [permit.status, permit.applicationType]);

  const run = async (fn: () => Promise<{ success: boolean; error?: string }>, ok: string) => {
    setBusy(true);
    try {
      const res = await fn();
      if (!res.success) {
        toast.error(res.error ?? "Something went wrong.");
        return false;
      }
      toast.success(ok);
      await onChanged();
      return true;
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle className="text-lg">{permit.permitteeName}</DialogTitle>
          <PermitStatusBadge status={permit.status} />
        </div>
        <DialogDescription className="font-mono text-xs">
          {[
            permit.permitType === "DRIVER" ? "Driver" : "Operator",
            permit.applicationType === "RENEWAL" ? "Renewal" : "New",
            permit.permitYear,
            permit.permitteeCode,
            permit.franchiseBodyNumber != null ? `Body #${permit.franchiseBodyNumber}` : null,
            permit.plateNumber,
          ]
            .filter(Boolean)
            .join(" · ")}
        </DialogDescription>
      </DialogHeader>

      {/* STEPPER */}
      {permit.status !== "CANCELLED" && (
        <ol className="flex items-center gap-2 text-xs">
          {STEPS.map((s, i) => {
            const done = i < current || (i === current && s.key === "ACTIVE");
            const active = i === current && s.key !== "ACTIVE";
            return (
              <li key={s.key} className="flex flex-1 items-center gap-1.5">
                {done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Circle className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground/50")} />
                )}
                <span className={cn(active ? "font-semibold text-foreground" : "text-muted-foreground")}>
                  {s.label}
                </span>
                {i < STEPS.length - 1 && <span className="h-px flex-1 bg-border" />}
              </li>
            );
          })}
        </ol>
      )}

      {/* SUMMARY */}
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg bg-muted/40 p-3 text-xs">
        <div>
          <dt className="text-muted-foreground">Application no.</dt>
          <dd className="font-mono">{permit.applicationNo ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Permit no.</dt>
          <dd className="font-mono font-semibold">{permit.permitNo ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Fee</dt>
          <dd>{permit.status === "CLEARANCES_PENDING" ? "—" : formatPeso(permit.feeAmount)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">OR no.</dt>
          <dd className="font-mono">
            {permit.orNumber ?? "—"}
            {permit.paidAt && <span className="text-muted-foreground"> · {formatDate(permit.paidAt)}</span>}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Issued</dt>
          <dd>
            {formatDate(permit.issuedAt)}
            {permit.issuedBy && <span className="text-muted-foreground"> · {permit.issuedBy}</span>}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Expires</dt>
          <dd>{formatDate(permit.expiresAt)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Filed</dt>
          <dd>{formatDate(permit.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Unpaid violations</dt>
          <dd className={permit.unpaidViolations > 0 ? "font-semibold text-red-600" : undefined}>
            {permit.permitType === "DRIVER" ? permit.unpaidViolations : "n/a"}
          </dd>
        </div>
        {permit.revokedReason && (
          <div className="col-span-full">
            <dt className="text-muted-foreground">Revoked</dt>
            <dd>
              {formatDate(permit.revokedAt)} by {permit.revokedBy}: {permit.revokedReason}
            </dd>
          </div>
        )}
        {permit.remarks && (
          <div className="col-span-full">
            <dt className="text-muted-foreground">Remarks</dt>
            <dd className="whitespace-pre-line">{permit.remarks}</dd>
          </div>
        )}
      </dl>

      {/* CLEARANCES */}
      {permit.clearances.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Clearances</h3>
            <span
              className={cn(
                "text-xs",
                evaluation.complete ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"
              )}
            >
              {evaluation.complete
                ? "Requirements met"
                : `Needs: ${evaluation.missing.join(" and ")}`}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Required: Barangay clearance, plus either a Police or an NBI clearance. Each must be verified and
            still valid.
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {permit.clearances.map((c) => (
              <ClearanceCard
                key={`${c.id}-${c.status}-${c.referenceNo}`}
                clearance={c}
                editable={clearancesEditable}
                onChanged={onChanged}
              />
            ))}
          </div>
        </section>
      )}

      {/* NEXT STEP */}
      <section className="space-y-2 border-t pt-3">
        {permit.status === "CLEARANCES_PENDING" && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Assess fee</h3>
            {permit.unpaidViolations > 0 && (
              <div className="flex items-center gap-2 rounded-md border border-red-500/30 bg-red-500/5 p-2 text-xs text-red-700 dark:text-red-400">
                <ShieldAlert className="h-4 w-4" />
                The driver has {permit.unpaidViolations} unpaid violation ticket(s). They must be settled first.
              </div>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor="fee" className="text-xs">
                  Mayor&apos;s permit fee (PHP)
                </Label>
                <Input
                  id="fee"
                  type="number"
                  min={0}
                  step="0.01"
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                  className="h-9 w-40"
                />
              </div>
              <Button
                type="button"
                disabled={busy || !evaluation.complete || permit.unpaidViolations > 0}
                onClick={() =>
                  run(
                    () => assessPermit(permit.id, fee === "" ? undefined : Number(fee)),
                    "Assessed. Waiting for payment."
                  )
                }
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Assess and send for payment
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Prefilled from the active &quot;Mayor&apos;s Permit&quot; fee rules for{" "}
              {permit.applicationType === "RENEWAL" ? "renewals" : "new applications"}.
            </p>
          </div>
        )}

        {permit.status === "FOR_PAYMENT" && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Record payment of {formatPeso(permit.feeAmount)}</h3>
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor="or-number" className="text-xs">
                  OR number
                </Label>
                <Input
                  id="or-number"
                  value={orNumber}
                  onChange={(e) => setOrNumber(e.target.value)}
                  className="h-9 w-44"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="paid-at" className="text-xs">
                  Date paid
                </Label>
                <Input
                  id="paid-at"
                  type="date"
                  value={paidAt}
                  onChange={(e) => setPaidAt(e.target.value)}
                  className="h-9 w-40"
                />
              </div>
              <Button
                type="button"
                disabled={busy || !orNumber.trim()}
                onClick={() => run(() => recordPermitPayment(permit.id, orNumber, paidAt), "Payment recorded.")}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Record payment
              </Button>
            </div>
          </div>
        )}

        {permit.status === "PAID" && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              Paid under OR <span className="font-mono">{permit.orNumber}</span>. Issue the permit to assign its
              number; it will expire Dec 31, {permit.permitYear}.
            </p>
            <Button
              type="button"
              disabled={busy}
              onClick={() => run(() => issuePermit(permit.id), "Permit issued.")}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
              Issue permit
            </Button>
          </div>
        )}

        {permit.status === "EXPIRED" && (
          <p className="text-sm text-muted-foreground">
            This permit expired on {formatDate(permit.expiresAt)}. File a renewal application for the new year.
          </p>
        )}

        {/* CANCEL / REVOKE */}
        {(CANCELLABLE_STATUSES.includes(permit.status as PermitStatus) || permit.status === "ACTIVE") && (
          <div className="pt-2">
            {closing === null ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive"
                onClick={() => setClosing(permit.status === "ACTIVE" ? "revoke" : "cancel")}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {permit.status === "ACTIVE" ? "Revoke permit" : "Cancel application"}
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  autoFocus
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={closing === "revoke" ? "Reason for revoking" : "Reason for cancelling"}
                  className="h-8 max-w-sm text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busy || !reason.trim()}
                  onClick={async () => {
                    const ok =
                      closing === "revoke"
                        ? await run(() => revokePermit(permit.id, reason), "Permit revoked.")
                        : await run(() => cancelPermitApplication(permit.id, reason), "Application cancelled.");
                    if (ok) {
                      setClosing(null);
                      setReason("");
                    }
                  }}
                >
                  {closing === "revoke" ? "Revoke" : "Cancel application"}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setClosing(null)}>
                  Keep
                </Button>
              </div>
            )}
          </div>
        )}
      </section>
    </>
  );
}
