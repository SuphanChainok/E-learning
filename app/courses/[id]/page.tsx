import Academy from "../../ui";
import { enforceCompanySelectedOnServer } from "../../../lib/onboarding-guard";
import CompanyDeletedScreen from "../../../components/common/CompanyDeletedScreen";

export const dynamic = "force-dynamic";

export default async function CourseClassroomPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const guard = await enforceCompanySelectedOnServer();
  if (guard.companyDeleted) {
    return <CompanyDeletedScreen {...guard.companyDeleted} />;
  }
  const { id } = await params;
  return (
    <Academy
      initialReady={false}
      initialView="catalog"
      initialCourseId={decodeURIComponent(id || "")}
    />
  );
}
