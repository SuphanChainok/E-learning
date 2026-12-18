import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { readSessionPayload } from "./security.ts";
import { userBy } from "./store.ts";
import {
  hasSelectedCompany,
  isAdminRole,
  normalizeCompanyCode,
} from "./types.ts";
import { loadLiveCompanyIds } from "./company-service.ts";

export const ONBOARDING_SELECT_COMPANY_PATH = "/onboarding/select-company";

export interface CompanyDeletedGuardInfo {
  deletedCompany: string;
  hasOtherCompanies: boolean;
  availableCompaniesCount: number;
}

export interface ServerOnboardingGuardResult {
  companyDeleted?: CompanyDeletedGuardInfo;
}

/**
 * ตรวจสอบที่ฝั่ง Server (Session + Database) ว่า:
 * 1) บริษัทที่ผู้ใช้อยู่ใน Session หรือ Database ยังมีอยู่จริงใน Collection `companies` หรือไม่
 *    -> หากถูกลบไปแล้ว คืนค่า `companyDeleted` เพื่อแสดงหน้าแจ้งเตือนเต็มหน้า (ห้าม Render หน้า Dashboard)
 * 2) หากผู้ใช้ยังไม่ได้เลือกบริษัทเลย -> สั่ง redirect("/onboarding/select-company") ทันที
 */
export async function enforceCompanySelectedOnServer(): Promise<ServerOnboardingGuardResult> {
  const cookieStore = await cookies();
  const token = cookieStore.get("aag_session")?.value || "";
  if (!token) return {};

  const payload = readSessionPayload(token);
  if (!payload?.id) return {};

  let needsOnboarding = false;
  try {
    const [dbUser, liveCompanyIds] = await Promise.all([
      userBy("id", payload.id),
      loadLiveCompanyIds(),
    ]);
    if (!dbUser || dbUser.isActive === false) {
      return {};
    }

    const cookieCompany = normalizeCompanyCode(payload.company || "");
    const dbCompany = normalizeCompanyCode(
      dbUser.companyId || dbUser.company || "",
    );

    const deletedCompanyCandidate =
      cookieCompany &&
      cookieCompany !== "ALL" &&
      !liveCompanyIds.has(cookieCompany)
        ? cookieCompany
        : dbCompany && dbCompany !== "ALL" && !liveCompanyIds.has(dbCompany)
          ? dbCompany
          : "";

    if (deletedCompanyCandidate) {
      const remainingUserCompanies = Array.isArray(dbUser.allowedCompanies)
        ? dbUser.allowedCompanies
            .map((c) => normalizeCompanyCode(c))
            .filter((c) => Boolean(c) && liveCompanyIds.has(c))
        : [];
      const hasOtherCompanies = isAdminRole(dbUser.role)
        ? liveCompanyIds.size > 0
        : Array.isArray(dbUser.allowedCompanies)
          ? remainingUserCompanies.length > 0
          : liveCompanyIds.size > 0;

      return {
        companyDeleted: {
          deletedCompany: deletedCompanyCandidate,
          hasOtherCompanies,
          availableCompaniesCount: liveCompanyIds.size,
        },
      };
    }

    // ตรวจสอบสิทธิ์บริษัทที่เหลืออยู่กับบริษัทที่มีอยู่จริงในระบบ
    const hasValidCompany =
      (Boolean(dbCompany) && liveCompanyIds.has(dbCompany)) ||
      (Array.isArray(dbUser.allowedCompanies) &&
        dbUser.allowedCompanies.some((c) =>
          liveCompanyIds.has(normalizeCompanyCode(c)),
        ));
    needsOnboarding = !hasValidCompany && !hasSelectedCompany(dbUser);
    if (!hasValidCompany) {
      needsOnboarding = true;
    }
  } catch {
    needsOnboarding = payload.hasCompany === false;
  }

  if (needsOnboarding) {
    redirect(ONBOARDING_SELECT_COMPANY_PATH);
  }

  return {};
}
