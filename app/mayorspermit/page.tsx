import { getPermits, getPermitteeOptions } from "./actions";
import { PermitClient } from "./component/permit-client";

export const metadata = {
  title: "Mayor's Permit | MTOP Portal",
  description:
    "Mayor's permit applications for tricycle drivers and operators: barangay and police/NBI clearance tracking, assessment, payment and issuance.",
};

export default async function MayorsPermitPage() {
  const [permitRes, optionsRes] = await Promise.all([getPermits(), getPermitteeOptions()]);

  return (
    <PermitClient
      initialPermits={permitRes.success ? permitRes.permits : []}
      loadError={permitRes.success ? null : permitRes.error}
      drivers={optionsRes.success ? optionsRes.drivers : []}
      operators={optionsRes.success ? optionsRes.operators : []}
    />
  );
}
