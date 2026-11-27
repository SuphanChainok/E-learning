import {
  isAdminRole,
  normalizeCompanyCode,
  normalizeRole,
  resolveCourseCompany,
  type User,
  type View,
} from "./types.ts";

export type PermissionKey =
  | "dashboard"
  | "catalog"
  | "my_learning"
  | "certificates"
  | "manage_courses"
  | "learner_reports"
  | "manage_users"
  | "manage_companies"
  | "manage_permissions";

export type PermissionGroupKey = "learning" | "teaching" | "system";

export interface PermissionFlowItem {
  order: number;
  key: PermissionKey;
  label: string;
  shortLabel: string;
  description: string;
  level: 1 | 2 | 3 | 4;
  levelLabel: string;
  group: PermissionGroupKey;
  route: string;
  viewKey?: View;
}

export const PERMISSION_FLOW: readonly PermissionFlowItem[] = [
  {
    order: 1,
    key: "dashboard",
    label: "ภาพรวมของฉัน",
    shortLabel: "ภาพรวมของฉัน",
    description: "ดูสถิติการเรียนรู้ คอร์สแนะนำ และความคืบหน้าภาพรวม",
    level: 1,
    levelLabel: "ระดับ 1: พื้นฐาน",
    group: "learning",
    route: "/",
    viewKey: "dashboard",
  },
  {
    order: 2,
    key: "catalog",
    label: "สำรวจคอร์สเรียน",
    shortLabel: "สำรวจคอร์สเรียน",
    description: "ค้นหาและเลือกเรียนหลักสูตรทั้งหมดในบริษัท",
    level: 1,
    levelLabel: "ระดับ 1: พื้นฐาน",
    group: "learning",
    route: "/?view=catalog",
    viewKey: "catalog",
  },
  {
    order: 3,
    key: "my_learning",
    label: "การเรียนรู้ของฉัน",
    shortLabel: "การเรียนรู้ของฉัน",
    description: "ติดตามบทเรียนที่กำลังเรียนอยู่และเรียนต่อได้ทันที",
    level: 1,
    levelLabel: "ระดับ 1: พื้นฐาน",
    group: "learning",
    route: "/?view=my",
    viewKey: "my",
  },
  {
    order: 4,
    key: "certificates",
    label: "ใบประกาศนียบัตร",
    shortLabel: "ใบประกาศนียบัตร",
    description: "ดูและพิมพ์ใบประกาศนียบัตรเมื่อเรียนจบและสอบผ่าน",
    level: 1,
    levelLabel: "ระดับ 1: พื้นฐาน",
    group: "learning",
    route: "/?view=certificates",
    viewKey: "certificates",
  },
  {
    order: 5,
    key: "manage_courses",
    label: "จัดการหลักสูตร / สร้างคอร์ส",
    shortLabel: "จัดการหลักสูตร",
    description: "สร้าง แก้ไข อัปโหลดวิดีโอ/PDF และนำเข้าข้อสอบ",
    level: 2,
    levelLabel: "ระดับ 2: ผู้จัดการเรียน",
    group: "teaching",
    route: "/admin/courses",
    viewKey: "admin",
  },
  {
    order: 6,
    key: "learner_reports",
    label: "ดูรายงานผู้เรียน & Export Excel",
    shortLabel: "รายงานผู้เรียน",
    description: "ตรวจสอบความคืบหน้า ผลสอบ และส่งออกไฟล์ Excel 2 ชีต",
    level: 2,
    levelLabel: "ระดับ 2: ผู้จัดการเรียน",
    group: "teaching",
    route: "/admin/reports",
  },
  {
    order: 7,
    key: "manage_users",
    label: "จัดการรายชื่อผู้ใช้งาน",
    shortLabel: "รายชื่อผู้ใช้งาน",
    description: "เพิ่มผู้ใช้งาน ซิงค์บุคลากร และมอบหมายคอร์สเรียน",
    level: 3,
    levelLabel: "ระดับ 3: ผู้ดูแลระบบ",
    group: "system",
    route: "/admin/users",
  },
  {
    order: 8,
    key: "manage_companies",
    label: "จัดการบริษัท",
    shortLabel: "จัดการบริษัท",
    description: "สร้าง แก้ไข และตั้งค่าข้อมูลบริษัทในระบบ Multi-Company",
    level: 3,
    levelLabel: "ระดับ 3: ผู้ดูแลระบบ",
    group: "system",
    route: "/admin/companies",
  },
  {
    order: 9,
    key: "manage_permissions",
    label: "กำหนดสิทธิ์การใช้งาน",
    shortLabel: "กำหนดสิทธิ์การใช้งาน",
    description: "ปลดล็อก/ล็อกสิทธิ์การเข้าถึงเมนูและฟังก์ชันรายบุคคล",
    level: 4,
    levelLabel: "ระดับ 4: Super Admin",
    group: "system",
    route: "/admin/permissions",
  },
] as const;

export const PERMISSION_FLOW_GROUPS: readonly {
  key: PermissionGroupKey;
  step: number;
  title: string;
  subtitle: string;
}[] = [
  {
    key: "learning",
    step: 1,
    title: "1. การเรียนรู้",
    subtitle: "สิทธิ์พื้นฐานสำหรับพนักงานและผู้เข้าอบรมทุกคน",
  },
  {
    key: "teaching",
    step: 2,
    title: "2. การสอนและรายงาน",
    subtitle: "สิทธิ์สำหรับผู้จัดการเรียน (Instructor / Manager) สร้างคอร์สและติดตามผล",
  },
  {
    key: "system",
    step: 3,
    title: "3. การจัดการระบบ",
    subtitle: "สิทธิ์ระดับสูงสำหรับผู้ดูแลระบบ (Admin / Super Admin)",
  },
] as const;

const VALID_PERMISSION_SET = new Set<PermissionKey>(
  PERMISSION_FLOW.map((item) => item.key),
);

const PERMISSION_ORDER_INDEX = new Map<PermissionKey, number>(
  PERMISSION_FLOW.map((item, idx) => [item.key, idx]),
);

export const DEFAULT_LEARNER_PERMISSIONS: PermissionKey[] = [
  "dashboard",
  "catalog",
  "my_learning",
  "certificates",
];

export const DEFAULT_INSTRUCTOR_PERMISSIONS: PermissionKey[] = [
  ...DEFAULT_LEARNER_PERMISSIONS,
  "manage_courses",
  "learner_reports",
];

export const ALL_PERMISSIONS: PermissionKey[] = PERMISSION_FLOW.map(
  (item) => item.key,
);

export const ADMIN_PERMISSION_KEYS: readonly PermissionKey[] = [
  "manage_courses",
  "learner_reports",
  "manage_users",
  "manage_companies",
  "manage_permissions",
] as const;

export const PERMISSION_PRESETS: readonly {
  id: "learner" | "instructor" | "admin";
  label: string;
  permissions: PermissionKey[];
}[] = [
  {
    id: "learner",
    label: "สิทธิ์ผู้เรียนทั่วไป",
    permissions: DEFAULT_LEARNER_PERMISSIONS,
  },
  {
    id: "instructor",
    label: "สิทธิ์ผู้จัดการเรียน (Instructor)",
    permissions: DEFAULT_INSTRUCTOR_PERMISSIONS,
  },
  {
    id: "admin",
    label: "สิทธิ์ Admin ทั้งหมด",
    permissions: ALL_PERMISSIONS,
  },
] as const;

export const VIEW_TO_PERMISSION: Record<View, PermissionKey | null> = {
  dashboard: "dashboard",
  catalog: "catalog",
  my: "my_learning",
  certificates: "certificates",
  admin: "manage_courses",
  profile: null,
};

export function sanitizePermissions(raw: unknown): PermissionKey[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<PermissionKey>();
  for (const item of raw) {
    const key = String(item || "").trim() as PermissionKey;
    if (VALID_PERMISSION_SET.has(key)) {
      unique.add(key);
    }
  }
  return Array.from(unique).sort(
    (a, b) =>
      (PERMISSION_ORDER_INDEX.get(a) ?? 99) -
      (PERMISSION_ORDER_INDEX.get(b) ?? 99),
  );
}

export function getDefaultPermissionsForRole(
  role?: string | null,
): PermissionKey[] {
  const norm = normalizeRole(role);
  if (norm === "admin") return [...ALL_PERMISSIONS];
  if (norm === "manager") return [...DEFAULT_INSTRUCTOR_PERMISSIONS];
  return [...DEFAULT_LEARNER_PERMISSIONS];
}

export function isSuperAdminRole(role?: string | null): boolean {
  const raw = String(role || "").trim().toLowerCase();
  return raw === "super_admin" || raw === "superadmin";
}

export function getEffectivePermissions(
  user?: Pick<User, "role" | "permissions"> | null,
): PermissionKey[] {
  if (!user) return [];
  if (isSuperAdminRole(user.role)) {
    return [...ALL_PERMISSIONS];
  }
  if (Array.isArray(user.permissions)) {
    return sanitizePermissions(user.permissions);
  }
  return getDefaultPermissionsForRole(user.role);
}

export function hasPermission(
  user: Pick<User, "role" | "permissions"> | null | undefined,
  permission: PermissionKey,
): boolean {
  if (!user) return false;
  if (isSuperAdminRole(user.role)) return true;
  return getEffectivePermissions(user).includes(permission);
}

export function hasAnyAdminPermission(
  user: Pick<User, "role" | "permissions"> | null | undefined,
): boolean {
  if (!user) return false;
  if (isSuperAdminRole(user.role)) return true;
  const effective = getEffectivePermissions(user);
  return ADMIN_PERMISSION_KEYS.some((key) => effective.includes(key));
}

export function canManagePermissions(
  user: Pick<User, "role" | "permissions"> | null | undefined,
): boolean {
  if (!user) return false;
  if (isSuperAdminRole(user.role) || isAdminRole(user.role)) return true;
  return hasPermission(user, "manage_permissions");
}

export interface CompanyAccessUserLike {
  role?: string | null;
  company?: string | null;
  companyId?: string | null;
  allowedCompanies?: readonly string[] | null;
}

export interface CompanyScopedCourseLike {
  id: string;
  company?: string;
  companyId?: string;
  companyCode?: string;
}

/**
 * Resolves effective allowed companies for an account.
 * Returns `null` when company access is unrestricted (super_admin or legacy user without company/allowedCompanies).
 * Returns `string[]` (possibly `[]` when explicitly revoked) when company access is scoped.
 */
export function resolveEffectiveAllowedCompanies(
  user: CompanyAccessUserLike | null | undefined,
  allCompanyIds?: readonly string[],
): string[] | null {
  if (!user) return [];
  const normalizedAll = Array.isArray(allCompanyIds)
    ? Array.from(
        new Set(allCompanyIds.map((c) => normalizeCompanyCode(c)).filter(Boolean)),
      )
    : [];

  if (isSuperAdminRole(user.role)) {
    return normalizedAll.length > 0 ? normalizedAll : null;
  }

  if (Array.isArray(user.allowedCompanies)) {
    return Array.from(
      new Set(
        user.allowedCompanies
          .map((c) => normalizeCompanyCode(c))
          .filter((c) => Boolean(c) && c !== "ALL"),
      ),
    );
  }

  if (isAdminRole(user.role)) {
    return normalizedAll.length > 0 ? normalizedAll : null;
  }

  const home = normalizeCompanyCode(user.companyId || user.company);
  if (home && home !== "ALL") {
    return [home];
  }

  return normalizedAll.length > 0 ? normalizedAll : null;
}

export function hasAllCompaniesAccess(
  allowedCompanies: readonly string[] | null | undefined,
  allCompanyIds: readonly string[],
): boolean {
  if (allowedCompanies === null) return true;
  if (!Array.isArray(allowedCompanies) || allCompanyIds.length === 0) {
    return false;
  }
  const allowedSet = new Set(
    allowedCompanies.map((c) => normalizeCompanyCode(c)).filter(Boolean),
  );
  return allCompanyIds.every((id) => allowedSet.has(normalizeCompanyCode(id)));
}

export function isCompanyAllowedForUser(
  user: CompanyAccessUserLike | null | undefined,
  targetCompany: string | null | undefined,
  allCompanyIds?: readonly string[],
): boolean {
  if (!user) return false;
  if (isSuperAdminRole(user.role) || isAdminRole(user.role)) return true;

  const allowed = resolveEffectiveAllowedCompanies(user, allCompanyIds);
  if (allowed === null) return true;
  if (allowed.length === 0) return false;

  const normalizedTarget = normalizeCompanyCode(targetCompany);
  if (!normalizedTarget || normalizedTarget === "ALL") {
    return allowed.length > 0;
  }
  return allowed.includes(normalizedTarget);
}

export function filterCoursesByAllowedCompanies<
  T extends CompanyScopedCourseLike,
>(
  courses: readonly T[],
  allowedCompanies: readonly string[] | null | undefined,
  allCompanyIds?: readonly string[],
): T[] {
  if (allowedCompanies === null || allowedCompanies === undefined) {
    return [...courses];
  }

  const normalizedAllowed = Array.from(
    new Set(
      allowedCompanies
        .map((c) => normalizeCompanyCode(c))
        .filter((c) => Boolean(c) && c !== "ALL"),
    ),
  );
  if (normalizedAllowed.length === 0) {
    return [];
  }
  if (
    allCompanyIds &&
    allCompanyIds.length > 0 &&
    hasAllCompaniesAccess(normalizedAllowed, allCompanyIds)
  ) {
    return [...courses];
  }

  const allowedSet = new Set(normalizedAllowed);
  return courses.filter((course) => {
    const courseComp = normalizeCompanyCode(resolveCourseCompany(course));
    return allowedSet.has(courseComp);
  });
}

export function pruneAssignedCoursesForAllowedCompanies<
  T extends CompanyScopedCourseLike,
>(
  assignedCourses: readonly string[] | undefined,
  allowedCompanies: readonly string[] | null | undefined,
  allCourses: readonly T[],
  allCompanyIds?: readonly string[],
): string[] {
  const rawList = Array.isArray(assignedCourses)
    ? Array.from(new Set(assignedCourses.map((id) => String(id || "").trim()).filter(Boolean)))
    : ["all"];

  if (allowedCompanies === null || allowedCompanies === undefined) {
    return rawList.includes("all") ? ["all"] : rawList;
  }

  const eligibleCourses = filterCoursesByAllowedCompanies(
    allCourses,
    allowedCompanies,
    allCompanyIds,
  );
  if (eligibleCourses.length === 0) {
    return [];
  }

  const isAllCompanies = Boolean(
    allCompanyIds &&
      allCompanyIds.length > 0 &&
      hasAllCompaniesAccess(allowedCompanies, allCompanyIds),
  );

  if (rawList.includes("all")) {
    return isAllCompanies ? ["all"] : eligibleCourses.map((c) => c.id);
  }

  const eligibleIds = new Set(eligibleCourses.map((c) => c.id));
  return rawList.filter((id) => eligibleIds.has(id));
}

export function syncAssignedCoursesForCompanyChange<
  T extends CompanyScopedCourseLike,
>(params: {
  prevAllowedCompanies: readonly string[] | null | undefined;
  nextAllowedCompanies: readonly string[] | null | undefined;
  prevAssignedCourses: readonly string[] | undefined;
  allCourses: readonly T[];
  allCompanyIds: readonly string[];
  unlockAllOnFullCompanies?: boolean;
}): string[] {
  const {
    prevAllowedCompanies,
    nextAllowedCompanies,
    prevAssignedCourses,
    allCourses,
    allCompanyIds,
    unlockAllOnFullCompanies = false,
  } = params;

  const normalizeList = (list: readonly string[] | null | undefined) =>
    list === null || list === undefined
      ? null
      : Array.from(
          new Set(
            list
              .map((c) => normalizeCompanyCode(c))
              .filter((c) => Boolean(c) && c !== "ALL"),
          ),
        );

  const prevNorm = normalizeList(prevAllowedCompanies);
  const nextNorm = normalizeList(nextAllowedCompanies);

  if (nextNorm !== null && nextNorm.length === 0) {
    return [];
  }

  const nextHasAll =
    nextNorm === null || hasAllCompaniesAccess(nextNorm, allCompanyIds);
  if (nextHasAll && unlockAllOnFullCompanies) {
    return ["all"];
  }

  const nextEligible = filterCoursesByAllowedCompanies(
    allCourses,
    nextNorm,
    allCompanyIds,
  );
  const nextEligibleIdSet = new Set(nextEligible.map((c) => c.id));

  const rawPrevAssigned = Array.isArray(prevAssignedCourses)
    ? Array.from(
        new Set(
          prevAssignedCourses
            .map((id) => String(id || "").trim())
            .filter(Boolean),
        ),
      )
    : ["all"];

  // คงสิทธิ์รายคอร์สของบริษัทที่ยังเปิดอยู่ (รักษา Manual Override ของแอดมิน)
  let retainedIds: string[];
  if (rawPrevAssigned.includes("all")) {
    const prevEligible = filterCoursesByAllowedCompanies(
      allCourses,
      prevNorm,
      allCompanyIds,
    );
    retainedIds = prevEligible
      .map((c) => c.id)
      .filter((id) => nextEligibleIdSet.has(id));
  } else {
    retainedIds = rawPrevAssigned.filter((id) => nextEligibleIdSet.has(id));
  }

  // ปลดล็อกคอร์สทั้งหมดของบริษัทที่เพิ่งเปิดสิทธิ์เพิ่มให้อัตโนมัติ (Auto-Unlock)
  const prevAllowedSet = new Set(prevNorm === null ? allCompanyIds : prevNorm);
  const nextCompanyList = nextNorm === null ? allCompanyIds : nextNorm;
  const addedCompanySet = new Set(
    nextCompanyList.filter((code) => !prevAllowedSet.has(code)),
  );
  const autoUnlockedIds =
    addedCompanySet.size > 0
      ? allCourses
          .filter((course) => {
            const comp = normalizeCompanyCode(resolveCourseCompany(course));
            return addedCompanySet.has(comp) && nextEligibleIdSet.has(course.id);
          })
          .map((c) => c.id)
      : [];

  const merged = Array.from(new Set([...retainedIds, ...autoUnlockedIds]));
  if (
    nextHasAll &&
    nextEligible.length > 0 &&
    nextEligible.every((c) => merged.includes(c.id))
  ) {
    return ["all"];
  }
  return merged;
}
