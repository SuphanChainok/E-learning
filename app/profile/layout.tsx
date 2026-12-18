import type { ReactNode } from "react";
import { enforceCompanySelectedOnServer } from "../../lib/onboarding-guard";
import CompanyDeletedScreen from "../../components/common/CompanyDeletedScreen";

export const dynamic = "force-dynamic";

export default async function ProfileGuardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const guard = await enforceCompanySelectedOnServer();
  if (guard.companyDeleted) {
    return <CompanyDeletedScreen {...guard.companyDeleted} />;
  }
  return <>{children}</>;
}
