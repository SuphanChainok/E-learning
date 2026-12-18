import Academy from "./ui";
import { enforceCompanySelectedOnServer } from "../lib/onboarding-guard";
import CompanyDeletedScreen from "../components/common/CompanyDeletedScreen";

export const dynamic = "force-dynamic";

export default async function Page() {
  const guard = await enforceCompanySelectedOnServer();
  if (guard.companyDeleted) {
    return <CompanyDeletedScreen {...guard.companyDeleted} />;
  }
  return <Academy initialReady={false} />;
}
