import { getViolationOffenders, getViolationTypes, getViolations } from "./actions";
import { ViolationsClient } from "./components/violations-client";

export default async function ViolationsPage() {
  const [violations, types, offenders] = await Promise.all([
    getViolations(),
    getViolationTypes(),
    getViolationOffenders(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Violations</h2>
        <p className="text-muted-foreground mt-2">
          Record, monitor and settle driver and tricycle traffic violations. Unsettled tickets
          block City Traffic clearance for the offender&apos;s franchise.
        </p>
      </div>

      <ViolationsClient
        violations={violations.map((v) => ({
          id: v.id,
          ticketNo: v.ticketNo,
          status: v.status,
          remarks: v.remarks,
          issuedAt: v.issuedAt.toISOString(),
          type: { id: v.type.id, code: v.type.code, description: v.type.description, fineAmount: v.type.fineAmount },
          driver: v.driver
            ? {
                id: v.driver.id,
                name: `${v.driver.lastName}, ${v.driver.firstName}`,
                licenseNo: v.driver.licenseNo,
                operatorName: v.driver.operator?.name ?? null,
              }
            : null,
          tricycle: v.tricycle
            ? { id: v.tricycle.id, plateNo: v.tricycle.plateNo, bodyNumber: v.tricycle.bodyNumber }
            : null,
        }))}
        types={types.map((t) => ({
          id: t.id,
          code: t.code,
          description: t.description,
          fineAmount: t.fineAmount,
          ticketCount: t._count.violations,
        }))}
        drivers={offenders.drivers.map((d) => ({
          id: d.id,
          label: `${d.lastName}, ${d.firstName} (${d.licenseNo})`,
        }))}
        tricycles={offenders.tricycles.map((t) => ({
          id: t.id,
          label: `${t.plateNo} · Body ${t.bodyNumber}`,
        }))}
      />
    </div>
  );
}
