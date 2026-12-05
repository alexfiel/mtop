"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Check, FileUp, Loader2, Paperclip, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CLEARANCE_DEFAULT_VALIDITY_MONTHS,
  CLEARANCE_LABELS,
  addMonths,
  isClearanceValid,
  type ClearanceType,
} from "@/lib/permit/rules";
import { reviewClearance, saveClearance } from "../actions";
import type { PermitClearanceItem } from "../types";
import { ClearanceStatusBadge, formatDate, toDateInput } from "./permit-ui";

interface ClearanceCardProps {
  clearance: PermitClearanceItem;
  editable: boolean;
  onChanged: () => void | Promise<void>;
}

const OFFICE_PLACEHOLDER: Record<ClearanceType, string> = {
  BARANGAY: "e.g. Barangay Cogon",
  POLICE: "e.g. Tagbilaran City Police Station",
  NBI: "e.g. NBI Clearance Center, Tagbilaran",
};

export function ClearanceCard({ clearance, editable, onChanged }: ClearanceCardProps) {
  const type = clearance.clearanceType as ClearanceType;
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [form, setForm] = useState({
    referenceNo: clearance.referenceNo ?? "",
    issuingOffice: clearance.issuingOffice ?? "",
    issuedDate: toDateInput(clearance.issuedDate),
    validUntil: toDateInput(clearance.validUntil),
    documentUrl: clearance.documentUrl ?? "",
  });

  const hasDetails = Boolean(clearance.referenceNo || clearance.issuedDate);
  const expired =
    clearance.status === "VERIFIED" && !isClearanceValid(clearance) && Boolean(clearance.validUntil);

  const startEdit = () => {
    setForm({
      referenceNo: clearance.referenceNo ?? "",
      issuingOffice: clearance.issuingOffice ?? "",
      issuedDate: toDateInput(clearance.issuedDate),
      validUntil: toDateInput(clearance.validUntil),
      documentUrl: clearance.documentUrl ?? "",
    });
    setEditing(true);
  };

  const setIssuedDate = (value: string) => {
    setForm((f) => {
      const next = { ...f, issuedDate: value };
      // Prefill validity from the usual validity of this clearance type.
      if (value && !f.validUntil) {
        const months = CLEARANCE_DEFAULT_VALIDITY_MONTHS[type] ?? 6;
        next.validUntil = toDateInput(addMonths(new Date(value), months));
      }
      return next;
    });
  };

  const upload = async (file: File) => {
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body });
      const data = await res.json();
      if (!data?.url) throw new Error("Upload failed");
      setForm((f) => ({ ...f, documentUrl: data.url }));
      toast.success("Scan uploaded.");
    } catch {
      toast.error("Couldn't upload the file.");
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!form.referenceNo.trim() || !form.issuedDate) {
      toast.error("Reference no. and issue date are required.");
      return;
    }
    setBusy(true);
    try {
      const res = await saveClearance({ clearanceId: clearance.id, ...form });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(`${CLEARANCE_LABELS[type]} saved.`);
      setEditing(false);
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  const review = async (decision: "VERIFIED" | "REJECTED") => {
    setBusy(true);
    try {
      const res = await reviewClearance(clearance.id, decision, decision === "REJECTED" ? rejectReason : undefined);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(decision === "VERIFIED" ? "Clearance verified." : "Clearance rejected.");
      setRejecting(false);
      setRejectReason("");
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="font-medium text-sm">{CLEARANCE_LABELS[type] ?? clearance.clearanceType}</div>
        <ClearanceStatusBadge status={clearance.status} expired={expired} />
      </div>

      {!editing ? (
        <>
          {hasDetails ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Reference no.</dt>
              <dd className="font-mono">{clearance.referenceNo ?? "—"}</dd>
              <dt className="text-muted-foreground">Issued by</dt>
              <dd>{clearance.issuingOffice ?? "—"}</dd>
              <dt className="text-muted-foreground">Issued</dt>
              <dd>{formatDate(clearance.issuedDate)}</dd>
              <dt className="text-muted-foreground">Valid until</dt>
              <dd className={expired ? "text-red-600 font-medium" : undefined}>
                {formatDate(clearance.validUntil)}
              </dd>
              {clearance.verifiedBy && (
                <>
                  <dt className="text-muted-foreground">
                    {clearance.status === "REJECTED" ? "Rejected by" : "Verified by"}
                  </dt>
                  <dd>
                    {clearance.verifiedBy} · {formatDate(clearance.verifiedAt)}
                  </dd>
                </>
              )}
              {clearance.remarks && (
                <>
                  <dt className="text-muted-foreground">Remarks</dt>
                  <dd>{clearance.remarks}</dd>
                </>
              )}
            </dl>
          ) : (
            <p className="text-xs text-muted-foreground">Not submitted yet.</p>
          )}
          {clearance.documentUrl && (
            <a
              href={clearance.documentUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <Paperclip className="h-3 w-3" />
              View scanned copy
            </a>
          )}

          {editable && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Button type="button" size="sm" variant="outline" onClick={startEdit} disabled={busy}>
                <Pencil className="h-3 w-3" />
                {hasDetails ? "Edit" : "Record details"}
              </Button>
              {hasDetails && clearance.status !== "VERIFIED" && (
                <Button type="button" size="sm" onClick={() => review("VERIFIED")} disabled={busy}>
                  <Check className="h-3 w-3" />
                  Verify
                </Button>
              )}
              {hasDetails && clearance.status !== "REJECTED" && !rejecting && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => setRejecting(true)}
                  disabled={busy}
                >
                  <X className="h-3 w-3" />
                  Reject
                </Button>
              )}
            </div>
          )}

          {rejecting && (
            <div className="flex gap-1.5">
              <Input
                autoFocus
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason for rejecting"
                className="h-8 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => review("REJECTED")}
                disabled={busy || !rejectReason.trim()}
              >
                Reject
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setRejecting(false)}>
                Cancel
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs">Reference no.</Label>
              <Input
                value={form.referenceNo}
                onChange={(e) => setForm({ ...form, referenceNo: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Issuing office</Label>
              <Input
                value={form.issuingOffice}
                placeholder={OFFICE_PLACEHOLDER[type]}
                onChange={(e) => setForm({ ...form, issuingOffice: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Issue date</Label>
              <Input
                type="date"
                value={form.issuedDate}
                onChange={(e) => setIssuedDate(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Valid until</Label>
              <Input
                type="date"
                value={form.validUntil}
                onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Label
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs hover:bg-muted"
            >
              {uploading ? <Loader2 className="h-3 w-3 animate-spin" /> : <FileUp className="h-3 w-3" />}
              {form.documentUrl ? "Replace scan" : "Upload scan"}
              <input
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) upload(file);
                  e.target.value = "";
                }}
              />
            </Label>
            {form.documentUrl && (
              <a href={form.documentUrl} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                View
              </a>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Saving changes sets the clearance back to pending until it is verified again.
          </p>
          <div className="flex gap-1.5">
            <Button type="button" size="sm" onClick={save} disabled={busy || uploading}>
              {busy && <Loader2 className="h-3 w-3 animate-spin" />}
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
