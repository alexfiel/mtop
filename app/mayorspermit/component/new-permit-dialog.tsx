"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { PermitApplicationType, PermitType } from "@/lib/permit/rules";
import { createPermitApplication } from "../actions";
import type { DriverOption, OperatorOption, PermitItem } from "../types";
import { nativeSelectClass } from "./permit-ui";

interface NewPermitDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  drivers: DriverOption[];
  operators: OperatorOption[];
  permits: PermitItem[];
  onCreated: (permitId: string) => void | Promise<void>;
}

export function NewPermitDialog({
  open,
  onOpenChange,
  drivers,
  operators,
  permits,
  onCreated,
}: NewPermitDialogProps) {
  const [permitType, setPermitType] = useState<PermitType>("DRIVER");
  const [permitteeId, setPermitteeId] = useState("");
  const [permitYear, setPermitYear] = useState(() => new Date().getFullYear());
  const [applicationType, setApplicationType] = useState<PermitApplicationType>("NEW");
  const [remarks, setRemarks] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setPermitType("DRIVER");
    setPermitteeId("");
    setPermitYear(new Date().getFullYear());
    setApplicationType("NEW");
    setRemarks("");
  };

  // A permittee with an earlier issued permit is filed as a renewal by default.
  const choosePermittee = (id: string) => {
    setPermitteeId(id);
    const hadPermit = permits.some(
      (p) =>
        (permitType === "DRIVER" ? p.driverId === id : p.operatorId === id) &&
        p.permitNo !== null
    );
    setApplicationType(hadPermit ? "RENEWAL" : "NEW");
  };

  const submit = async () => {
    if (!permitteeId) {
      toast.error(permitType === "DRIVER" ? "Select a driver." : "Select an operator.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await createPermitApplication({
        permitType,
        applicationType,
        permitYear,
        driverId: permitType === "DRIVER" ? permitteeId : undefined,
        operatorId: permitType === "OPERATOR" ? permitteeId : undefined,
        remarks,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success("Application filed. Record the clearances next.");
      reset();
      onOpenChange(false);
      await onCreated(res.permitId);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New Mayor&apos;s permit application</DialogTitle>
          <DialogDescription>
            The application starts with Barangay, Police and NBI clearances pending. Barangay plus Police or
            NBI are needed before assessment.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Permit for</Label>
            <div className="grid grid-cols-2 gap-2">
              {(["DRIVER", "OPERATOR"] as const).map((t) => (
                <Button
                  key={t}
                  type="button"
                  variant={permitType === t ? "default" : "outline"}
                  onClick={() => {
                    setPermitType(t);
                    setPermitteeId("");
                    setApplicationType("NEW");
                  }}
                  className="h-9"
                >
                  {t === "DRIVER" ? "Driver" : "Operator"}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="permittee">{permitType === "DRIVER" ? "Driver" : "Operator"}</Label>
            <select
              id="permittee"
              className={nativeSelectClass}
              value={permitteeId}
              onChange={(e) => choosePermittee(e.target.value)}
            >
              <option value="">
                {permitType === "DRIVER" ? "Select an active driver" : "Select an operator"}
              </option>
              {permitType === "DRIVER"
                ? drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} · {d.driverId ?? d.licenseNo}
                      {d.franchiseBodyNumber != null ? ` · Body #${d.franchiseBodyNumber}` : ""}
                    </option>
                  ))
                : operators.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} · {o.operatorId}
                      {o.franchiseBodyNumber != null ? ` · Body #${o.franchiseBodyNumber}` : ""}
                    </option>
                  ))}
            </select>
            {permitType === "DRIVER" && drivers.length === 0 && (
              <p className="text-xs text-muted-foreground">No active drivers are registered yet.</p>
            )}
            {permitType === "OPERATOR" && operators.length === 0 && (
              <p className="text-xs text-muted-foreground">No operators are registered yet.</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="permit-year">Permit year</Label>
              <Input
                id="permit-year"
                type="number"
                min={2000}
                max={2100}
                value={permitYear}
                onChange={(e) => setPermitYear(parseInt(e.target.value, 10) || new Date().getFullYear())}
                className="h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="application-type">Application</Label>
              <select
                id="application-type"
                className={nativeSelectClass}
                value={applicationType}
                onChange={(e) => setApplicationType(e.target.value as PermitApplicationType)}
              >
                <option value="NEW">New</option>
                <option value="RENEWAL">Renewal</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="permit-remarks">Remarks (optional)</Label>
            <Textarea
              id="permit-remarks"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              rows={2}
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button type="button" onClick={submit} disabled={submitting || !permitteeId}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            File application
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
