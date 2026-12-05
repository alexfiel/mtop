"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  BadgeCheck,
  CalendarClock,
  ClipboardList,
  FilePlus2,
  RotateCcw,
  Search,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { evaluateClearances } from "@/lib/permit/rules";
import { getPermits } from "../actions";
import type { DriverOption, OperatorOption, PermitItem } from "../types";
import { NewPermitDialog } from "./new-permit-dialog";
import { PermitDetailDialog } from "./permit-detail-dialog";
import { PermitStatusBadge, formatDate } from "./permit-ui";

interface PermitClientProps {
  initialPermits: PermitItem[];
  loadError: string | null;
  drivers: DriverOption[];
  operators: OperatorOption[];
}

type Filter =
  | "ALL"
  | "CLEARANCES_PENDING"
  | "FOR_PAYMENT"
  | "PAID"
  | "ACTIVE"
  | "EXPIRING"
  | "CLOSED";

const DAY = 24 * 60 * 60 * 1000;

function isExpiringSoon(p: PermitItem, now: number) {
  if (p.status !== "ACTIVE" || !p.expiresAt) return false;
  const t = new Date(p.expiresAt).getTime();
  return t >= now && t - now <= 30 * DAY;
}

export function PermitClient({ initialPermits, loadError, drivers, operators }: PermitClientProps) {
  const router = useRouter();
  const [permits, setPermits] = useState<PermitItem[]>(initialPermits);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "DRIVER" | "OPERATOR">("ALL");
  const [query, setQuery] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const selected = permits.find((p) => p.id === selectedId) ?? null;

  const refresh = async (quiet = false) => {
    setIsRefreshing(true);
    try {
      const res = await getPermits();
      if (res.success) {
        setPermits(res.permits);
        if (!quiet) toast.success("Permit records refreshed.");
      } else {
        toast.error(res.error);
      }
    } catch {
      router.refresh();
    } finally {
      setIsRefreshing(false);
    }
  };

  const counts = useMemo(() => {
    const c = {
      CLEARANCES_PENDING: 0,
      FOR_PAYMENT: 0,
      PAID: 0,
      ACTIVE: 0,
      EXPIRING: 0,
      CLOSED: 0,
    };
    for (const p of permits) {
      if (p.status in c) c[p.status as keyof typeof c]++;
      if (["EXPIRED", "REVOKED", "CANCELLED"].includes(p.status)) c.CLOSED++;
      if (isExpiringSoon(p, now)) c.EXPIRING++;
    }
    return c;
  }, [permits, now]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return permits.filter((p) => {
      if (typeFilter !== "ALL" && p.permitType !== typeFilter) return false;
      if (filter === "EXPIRING" && !isExpiringSoon(p, now)) return false;
      if (filter === "CLOSED" && !["EXPIRED", "REVOKED", "CANCELLED"].includes(p.status)) return false;
      if (!["ALL", "EXPIRING", "CLOSED"].includes(filter) && p.status !== filter) return false;
      if (!q) return true;
      return [p.permitteeName, p.permitteeCode, p.permitNo, p.applicationNo, p.orNumber, p.plateNumber]
        .concat(p.franchiseBodyNumber != null ? [String(p.franchiseBodyNumber)] : [])
        .some((v) => v?.toLowerCase().includes(q));
    });
  }, [permits, filter, typeFilter, query, now]);

  const filters: { key: Filter; label: string; count?: number }[] = [
    { key: "ALL", label: "All", count: permits.length },
    { key: "CLEARANCES_PENDING", label: "Clearances pending", count: counts.CLEARANCES_PENDING },
    { key: "FOR_PAYMENT", label: "For payment", count: counts.FOR_PAYMENT },
    { key: "PAID", label: "For issuance", count: counts.PAID },
    { key: "ACTIVE", label: "Active", count: counts.ACTIVE },
    { key: "EXPIRING", label: "Expiring in 30 days", count: counts.EXPIRING },
    { key: "CLOSED", label: "Expired / revoked / cancelled", count: counts.CLOSED },
  ];

  const stats = [
    {
      label: "Clearances pending",
      value: counts.CLEARANCES_PENDING,
      icon: ClipboardList,
      tone: "text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20",
      filter: "CLEARANCES_PENDING" as Filter,
    },
    {
      label: "Awaiting payment / issuance",
      value: counts.FOR_PAYMENT + counts.PAID,
      icon: Wallet,
      tone: "text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20",
      filter: "FOR_PAYMENT" as Filter,
    },
    {
      label: "Active permits",
      value: counts.ACTIVE,
      icon: BadgeCheck,
      tone: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
      filter: "ACTIVE" as Filter,
    },
    {
      label: "Expiring in 30 days",
      value: counts.EXPIRING,
      icon: CalendarClock,
      tone: "text-red-600 dark:text-red-400 bg-red-500/10 border-red-500/20",
      filter: "EXPIRING" as Filter,
    },
  ];

  return (
    <div className="space-y-6">
      {/* PAGE HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <BadgeCheck className="h-6 w-6 text-primary" />
              Mayor&apos;s Permit
            </h1>
            <Badge variant="outline" className="font-mono text-xs text-primary border-primary/30">
              Drivers &amp; Operators
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            File applications, track barangay and police/NBI clearances, record payment and issue permits.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refresh()}
            disabled={isRefreshing}
            className="text-xs gap-1.5 h-9"
          >
            <RotateCcw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
            Refresh
          </Button>
          <Button type="button" size="sm" onClick={() => setNewOpen(true)} className="text-xs gap-1.5 h-9">
            <FilePlus2 className="h-4 w-4" />
            New application
          </Button>
        </div>
      </div>

      {loadError && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" />
          Couldn&apos;t load permits: {loadError}
        </div>
      )}

      {/* KPI STATS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <Card
            key={s.label}
            className="cursor-pointer border-border/60 shadow-xs transition-all hover:shadow-md"
            onClick={() => setFilter(s.filter)}
          >
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {s.label}
                </span>
                <div className={cn("p-2 rounded-xl border", s.tone)}>
                  <s.icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 text-3xl font-bold tracking-tight font-mono">{s.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* FILTERS */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <Button
              key={f.key}
              type="button"
              size="sm"
              variant={filter === f.key ? "default" : "outline"}
              onClick={() => setFilter(f.key)}
              className="text-xs h-8"
            >
              {f.label}
              {f.count !== undefined && (
                <span className="ml-1 font-mono opacity-70">{f.count}</span>
              )}
            </Button>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, ID, permit no., application no., OR, plate or body no."
              className="pl-8 h-9"
            />
          </div>
          <div className="flex gap-1.5">
            {(["ALL", "DRIVER", "OPERATOR"] as const).map((t) => (
              <Button
                key={t}
                type="button"
                size="sm"
                variant={typeFilter === t ? "secondary" : "ghost"}
                onClick={() => setTypeFilter(t)}
                className="text-xs h-9"
              >
                {t === "ALL" ? "All types" : t === "DRIVER" ? "Drivers" : "Operators"}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {/* TABLE */}
      <Card className="border-border/60 shadow-xs">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Permittee</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Year</TableHead>
                <TableHead>Application / Permit no.</TableHead>
                <TableHead>Clearances</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Expires</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                    {permits.length === 0
                      ? "No Mayor's permit applications yet. Use \"New application\" to file one."
                      : "No permits match this filter."}
                  </TableCell>
                </TableRow>
              ) : (
                visible.map((p) => {
                  const evaluation = evaluateClearances(p.clearances);
                  return (
                    <TableRow
                      key={p.id}
                      className="cursor-pointer"
                      onClick={() => setSelectedId(p.id)}
                    >
                      <TableCell>
                        <div className="font-medium">{p.permitteeName}</div>
                        <div className="text-xs text-muted-foreground font-mono">
                          {[p.permitteeCode, p.franchiseBodyNumber != null ? `Body #${p.franchiseBodyNumber}` : null]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {p.permitType === "DRIVER" ? "Driver" : "Operator"}
                        <div className="text-muted-foreground">
                          {p.applicationType === "RENEWAL" ? "Renewal" : "New"}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{p.permitYear ?? "—"}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {p.permitNo ? (
                          <span className="font-semibold">{p.permitNo}</span>
                        ) : (
                          <span className="text-muted-foreground">{p.applicationNo ?? "—"}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {p.clearances.length === 0 ? (
                          <span className="text-muted-foreground">—</span>
                        ) : evaluation.complete ? (
                          <span className="text-emerald-700 dark:text-emerald-400">Complete</span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-400">
                            Missing {evaluation.missing.length}
                          </span>
                        )}
                        {p.unpaidViolations > 0 && (
                          <div className="flex items-center gap-1 text-red-600 dark:text-red-400">
                            <ShieldAlert className="h-3 w-3" />
                            {p.unpaidViolations} unpaid violation{p.unpaidViolations > 1 ? "s" : ""}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <PermitStatusBadge status={p.status} />
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-xs",
                          isExpiringSoon(p, now) && "font-semibold text-red-600 dark:text-red-400"
                        )}
                      >
                        {formatDate(p.expiresAt)}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <NewPermitDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        drivers={drivers}
        operators={operators}
        permits={permits}
        onCreated={async (permitId) => {
          await refresh(true);
          setSelectedId(permitId);
        }}
      />

      <PermitDetailDialog
        permit={selected}
        onClose={() => setSelectedId(null)}
        onChanged={() => refresh(true)}
      />
    </div>
  );
}
