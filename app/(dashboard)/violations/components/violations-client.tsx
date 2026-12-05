"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Pencil, Plus, Receipt, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  deleteViolationType,
  recordViolation,
  saveViolationType,
  settleViolation,
} from "../actions";

export type ViolationRow = {
  id: string;
  ticketNo: string;
  status: string;
  remarks: string | null;
  issuedAt: string;
  type: { id: string; code: string; description: string; fineAmount: number };
  driver: { id: string; name: string; licenseNo: string; operatorName: string | null } | null;
  tricycle: { id: string; plateNo: string; bodyNumber: string } | null;
};

export type ViolationTypeRow = {
  id: string;
  code: string;
  description: string;
  fineAmount: number;
  ticketCount: number;
};

type Option = { id: string; label: string };

const UNSETTLED = ["UNPAID", "PENDING"];

const peso = (n: number) =>
  `₱${n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const selectClass =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

function StatusBadge({ status }: { status: string }) {
  if (UNSETTLED.includes(status)) return <Badge variant="destructive">{status}</Badge>;
  if (status === "PAID")
    return (
      <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
        PAID
      </Badge>
    );
  return <Badge variant="secondary">{status}</Badge>;
}

export function ViolationsClient({
  violations,
  types,
  drivers,
  tricycles,
}: {
  violations: ViolationRow[];
  types: ViolationTypeRow[];
  drivers: Option[];
  tricycles: Option[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"UNSETTLED" | "PAID" | "SETTLED" | "ALL">("UNSETTLED");
  const [recordOpen, setRecordOpen] = useState(false);
  const [settling, setSettling] = useState<ViolationRow | null>(null);
  const [editingType, setEditingType] = useState<ViolationTypeRow | "new" | null>(null);

  const stats = useMemo(() => {
    const open = violations.filter((v) => UNSETTLED.includes(v.status));
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    return {
      openCount: open.length,
      outstanding: open.reduce((sum, v) => sum + v.type.fineAmount, 0),
      issuedThisMonth: violations.filter((v) => new Date(v.issuedAt) >= monthStart).length,
      closedCount: violations.length - open.length,
    };
  }, [violations]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return violations.filter((v) => {
      if (statusFilter === "UNSETTLED" && !UNSETTLED.includes(v.status)) return false;
      if (statusFilter === "PAID" && v.status !== "PAID") return false;
      if (statusFilter === "SETTLED" && v.status !== "SETTLED") return false;
      if (!q) return true;
      return [
        v.ticketNo,
        v.type.code,
        v.type.description,
        v.driver?.name,
        v.driver?.licenseNo,
        v.driver?.operatorName,
        v.tricycle?.plateNo,
        v.tricycle?.bodyNumber,
      ]
        .filter(Boolean)
        .some((s) => s!.toLowerCase().includes(q));
    });
  }, [violations, query, statusFilter]);

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Unsettled tickets" value={stats.openCount.toLocaleString()} tone="danger" />
        <StatCard title="Outstanding fines" value={peso(stats.outstanding)} tone="danger" />
        <StatCard title="Issued this month" value={stats.issuedThisMonth.toLocaleString()} />
        <StatCard title="Paid or settled" value={stats.closedCount.toLocaleString()} />
      </div>

      <Tabs defaultValue="tickets" className="space-y-4">
        <TabsList>
          <TabsTrigger value="tickets">Tickets</TabsTrigger>
          <TabsTrigger value="types">Violation types</TabsTrigger>
        </TabsList>

        <TabsContent value="tickets" className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-1 gap-2">
              <div className="relative w-full max-w-sm">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search ticket, driver, license, plate…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-8"
                />
              </div>
              <select
                aria-label="Status"
                className={cn(selectClass, "w-44 shrink-0")}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              >
                <option value="UNSETTLED">Unsettled</option>
                <option value="PAID">Paid</option>
                <option value="SETTLED">Settled</option>
                <option value="ALL">All statuses</option>
              </select>
            </div>
            <Button
              onClick={() => {
                if (types.length === 0) {
                  toast.error("Add a violation type first, in the Violation types tab.");
                  return;
                }
                setRecordOpen(true);
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              Issue Ticket
            </Button>
          </div>

          <div className="rounded-md border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ticket</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Violation</TableHead>
                  <TableHead>Offender</TableHead>
                  <TableHead className="text-right">Fine</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                      {violations.length === 0
                        ? "No violations recorded yet."
                        : "No tickets match this search."}
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="font-mono text-xs">{v.ticketNo}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {new Date(v.issuedAt).toLocaleDateString("en-PH", {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{v.type.code}</div>
                        <div className="text-xs text-muted-foreground">{v.type.description}</div>
                      </TableCell>
                      <TableCell>
                        {v.driver && (
                          <div>
                            <div>{v.driver.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {v.driver.licenseNo}
                              {v.driver.operatorName ? ` · ${v.driver.operatorName}` : ""}
                            </div>
                          </div>
                        )}
                        {v.tricycle && (
                          <div className="text-xs text-muted-foreground">
                            Plate {v.tricycle.plateNo} · Body {v.tricycle.bodyNumber}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">{peso(v.type.fineAmount)}</TableCell>
                      <TableCell>
                        <StatusBadge status={v.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        {UNSETTLED.includes(v.status) ? (
                          <Button size="sm" variant="outline" onClick={() => setSettling(v)}>
                            <Receipt className="mr-1.5 h-3.5 w-3.5" />
                            Settle
                          </Button>
                        ) : (
                          <span
                            className="text-xs text-muted-foreground whitespace-normal line-clamp-2 max-w-56 inline-block text-left"
                            title={v.remarks ?? undefined}
                          >
                            {v.remarks?.split("\n").pop()}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="types" className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={() => setEditingType("new")}>
              <Plus className="mr-2 h-4 w-4" />
              Add violation type
            </Button>
          </div>
          <div className="rounded-md border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Fine</TableHead>
                  <TableHead className="text-right">Tickets</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {types.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                      No violation types yet. Add the ordinance violations and their fines here.
                    </TableCell>
                  </TableRow>
                ) : (
                  types.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="font-mono text-xs">{t.code}</TableCell>
                      <TableCell>{t.description}</TableCell>
                      <TableCell className="text-right">{peso(t.fineAmount)}</TableCell>
                      <TableCell className="text-right">{t.ticketCount}</TableCell>
                      <TableCell className="text-right space-x-1">
                        <Button size="icon-sm" variant="ghost" aria-label="Edit" onClick={() => setEditingType(t)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label="Delete"
                          disabled={t.ticketCount > 0}
                          onClick={async () => {
                            const res = await deleteViolationType(t.id);
                            if (res.success) {
                              toast.success(`Deleted ${t.code}.`);
                              router.refresh();
                            } else toast.error(res.error);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {recordOpen && (
        <RecordViolationDialog
          types={types}
          drivers={drivers}
          tricycles={tricycles}
          onClose={() => setRecordOpen(false)}
          onSaved={() => {
            setRecordOpen(false);
            router.refresh();
          }}
        />
      )}
      {settling && (
        <SettleViolationDialog
          violation={settling}
          onClose={() => setSettling(null)}
          onSaved={() => {
            setSettling(null);
            router.refresh();
          }}
        />
      )}
      {editingType && (
        <ViolationTypeDialog
          initial={editingType === "new" ? null : editingType}
          onClose={() => setEditingType(null)}
          onSaved={() => {
            setEditingType(null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

function StatCard({ title, value, tone }: { title: string; value: string; tone?: "danger" }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        {tone === "danger" ? (
          <AlertTriangle className="h-4 w-4 text-destructive" />
        ) : (
          <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
        )}
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-bold ${tone === "danger" ? "text-destructive" : ""}`}>{value}</div>
      </CardContent>
    </Card>
  );
}

function RecordViolationDialog({
  types,
  drivers,
  tricycles,
  onClose,
  onSaved,
}: {
  types: ViolationTypeRow[];
  drivers: Option[];
  tricycles: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const today = new Date();
  const localNow = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  const [typeId, setTypeId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [tricycleId, setTricycleId] = useState("");
  const [driverQuery, setDriverQuery] = useState("");
  const [ticketNo, setTicketNo] = useState("");
  const [issuedAt, setIssuedAt] = useState(localNow);
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);

  const driverOptions = useMemo(() => {
    const q = driverQuery.trim().toLowerCase();
    const list = q ? drivers.filter((d) => d.label.toLowerCase().includes(q)) : drivers;
    // keep the chosen driver visible even when it falls outside the search
    const chosen = drivers.find((d) => d.id === driverId);
    return chosen && !list.includes(chosen) ? [chosen, ...list] : list;
  }, [drivers, driverQuery, driverId]);

  const selectedType = types.find((t) => t.id === typeId);

  const submit = async () => {
    setSaving(true);
    const res = await recordViolation({
      ticketNo,
      violationTypeId: typeId,
      driverId: driverId || null,
      tricycleId: tricycleId || null,
      issuedAt: issuedAt ? new Date(issuedAt).toISOString() : undefined,
      remarks,
    });
    setSaving(false);
    if (res.success) {
      toast.success(`Ticket ${res.ticketNo} recorded.`);
      onSaved();
    } else {
      toast.error(res.error);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Issue violation ticket</DialogTitle>
          <DialogDescription>
            Cite a driver, a tricycle, or both. The ticket stays unsettled until it is paid or settled.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ticketNo">Ticket no.</Label>
              <Input
                id="ticketNo"
                placeholder="Auto-generated if blank"
                value={ticketNo}
                onChange={(e) => setTicketNo(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="issuedAt">Date and time</Label>
              <Input
                id="issuedAt"
                type="datetime-local"
                max={localNow}
                value={issuedAt}
                onChange={(e) => setIssuedAt(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="type">Violation</Label>
            <select id="type" className={selectClass} value={typeId} onChange={(e) => setTypeId(e.target.value)}>
              <option value="">Choose a violation…</option>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} · {t.description} ({peso(t.fineAmount)})
                </option>
              ))}
            </select>
            {selectedType && (
              <p className="text-xs text-muted-foreground">Fine: {peso(selectedType.fineAmount)}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="driver">Driver</Label>
            <Input
              placeholder="Filter drivers by name or license…"
              value={driverQuery}
              onChange={(e) => setDriverQuery(e.target.value)}
            />
            <select id="driver" className={selectClass} value={driverId} onChange={(e) => setDriverId(e.target.value)}>
              <option value="">No driver</option>
              {driverOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tricycle">Tricycle</Label>
            <select
              id="tricycle"
              className={selectClass}
              value={tricycleId}
              onChange={(e) => setTricycleId(e.target.value)}
            >
              <option value="">No tricycle</option>
              {tricycles.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="remarks">Remarks</Label>
            <Textarea
              id="remarks"
              placeholder="Location, apprehending officer, details…"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving || !typeId || (!driverId && !tricycleId)}>
            {saving ? "Saving…" : "Record ticket"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SettleViolationDialog({
  violation,
  onClose,
  onSaved,
}: {
  violation: ViolationRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState<"PAID" | "SETTLED">("PAID");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    const res = await settleViolation({ id: violation.id, status, reference, note });
    setSaving(false);
    if (res.success) {
      toast.success(`Ticket ${violation.ticketNo} marked ${status.toLowerCase()}.`);
      onSaved();
    } else {
      toast.error(res.error);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Settle ticket {violation.ticketNo}</DialogTitle>
          <DialogDescription>
            {violation.type.code} · {violation.type.description}. Fine {peso(violation.type.fineAmount)}.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="settle-status">Outcome</Label>
            <select
              id="settle-status"
              className={selectClass}
              value={status}
              onChange={(e) => setStatus(e.target.value as "PAID" | "SETTLED")}
            >
              <option value="PAID">Paid (fine collected)</option>
              <option value="SETTLED">Settled without payment (contested, waived)</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reference">{status === "PAID" ? "Official Receipt (OR) no." : "Reference no."}</Label>
            <Input
              id="reference"
              placeholder={status === "PAID" ? "e.g. OR-2026-001234" : "e.g. order or memo number"}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="note">Note</Label>
            <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving || !reference.trim()}>
            {saving ? "Saving…" : "Settle ticket"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ViolationTypeDialog({
  initial,
  onClose,
  onSaved,
}: {
  initial: ViolationTypeRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [code, setCode] = useState(initial?.code ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [fine, setFine] = useState(initial ? String(initial.fineAmount) : "");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    const res = await saveViolationType({
      id: initial?.id,
      code,
      description,
      fineAmount: parseFloat(fine),
    });
    setSaving(false);
    if (res.success) {
      toast.success(initial ? "Violation type updated." : "Violation type added.");
      onSaved();
    } else {
      toast.error(res.error);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{initial ? `Edit ${initial.code}` : "Add violation type"}</DialogTitle>
          <DialogDescription>Changing a fine affects how much every open ticket of this type owes.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="vt-code">Code</Label>
            <Input id="vt-code" placeholder="e.g. NO-HELMET" value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="vt-desc">Description</Label>
            <Input
              id="vt-desc"
              placeholder="e.g. Driving without a helmet"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="vt-fine">Fine (₱)</Label>
            <Input
              id="vt-fine"
              type="number"
              min="0"
              step="0.01"
              value={fine}
              onChange={(e) => setFine(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving || !code.trim() || !description.trim() || fine === ""}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
