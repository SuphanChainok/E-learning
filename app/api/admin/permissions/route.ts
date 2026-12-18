import { NextResponse, type NextRequest } from "next/server";
import { readSessionPayload } from "../../../../lib/security.ts";
import {
  allCourses,
  database,
  demo,
  memory,
  sanitizeAssignedCourses,
  sanitizeCompanyCodes,
  updateUserAccess,
  updateUsersAccessBulk,
  userBy,
} from "../../../../lib/store.ts";
import {
  isAdminRole,
  normalizeAvatarSource,
  normalizeCompanyCode,
  normalizeRole,
  resolveCourseCompany,
  type User,
} from "../../../../lib/types.ts";
import {
  canManagePermissions,
  filterCoursesByAllowedCompanies,
  getEffectivePermissions,
  hasAllCompaniesAccess,
  isSuperAdminRole,
  PERMISSION_FLOW,
  PERMISSION_FLOW_GROUPS,
  pruneAssignedCoursesForAllowedCompanies,
  resolveEffectiveAllowedCompanies,
  sanitizePermissions,
  syncAssignedCoursesForCompanyChange,
} from "../../../../lib/permissions.ts";
import { resolveEmpId } from "../../../../lib/learner-reports.ts";
import { triggerBackgroundMicrosoftAvatarSync } from "../../../../lib/microsoft-avatar-sync.ts";
import {
  createBulkNotifications,
  createNotification,
  type NotificationPayload,
} from "../../../../lib/notifications.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface DynamicCompanyOption {
  id: string;
  name: string;
  shortName: string;
  badge: string;
  themeColor?: string;
}

const DEFAULT_COMPANY_OPTIONS: DynamicCompanyOption[] = [
  {
    id: "AGE",
    name: "AGE Group",
    shortName: "AGE Group",
    badge: "AGE",
    themeColor: "emerald",
  },
  {
    id: "AAG+",
    name: "AAG+ Auto Gallery",
    shortName: "AAG+ Auto Gallery",
    badge: "AAG+",
    themeColor: "amber",
  },
  {
    id: "ABM",
    name: "Asia Biomass (ABM)",
    shortName: "Asia Biomass",
    badge: "ABM",
    themeColor: "teal",
  },
];

async function loadDynamicCompanies(): Promise<DynamicCompanyOption[]> {
  const byId = new Map<string, DynamicCompanyOption>();
  for (const c of DEFAULT_COMPANY_OPTIONS) {
    byId.set(c.id, c);
  }

  // รวมบริษัทจาก in-memory globals (กรณีสร้างใน Demo / Fallback)
  const globals = globalThis as unknown as {
    aagCompanies?: Array<{
      id: string;
      name?: string;
      shortName?: string;
      badge?: string;
      themeColor?: string;
    }>;
  };
  if (Array.isArray(globals.aagCompanies)) {
    for (const c of globals.aagCompanies) {
      const code = normalizeCompanyCode(c.id);
      if (code && !byId.has(code)) {
        byId.set(code, {
          id: code,
          name: c.name || code,
          shortName: c.shortName || c.name || code,
          badge: normalizeCompanyCode(c.badge || code) || code,
          themeColor: c.themeColor || "emerald",
        });
      }
    }
  }

  // ดึงบริษัททั้งหมดจาก MongoDB Collection `companies` แบบ Dynamic
  if (!demo) {
    try {
      const db = await database();
      const docs = await db.collection("companies").find({}).toArray();
      for (const doc of docs as any[]) {
        const code = normalizeCompanyCode(doc.id || doc.code);
        if (!code) continue;
        byId.set(code, {
          id: code,
          name: String(doc.name || code),
          shortName: String(doc.shortName || doc.name || code),
          badge: normalizeCompanyCode(doc.badge || code) || code,
          themeColor: String(doc.themeColor || "emerald"),
        });
      }
    } catch {
      // fallback to defaults + memory
    }
  }

  return Array.from(byId.values());
}

function getSessionFromRequest(req: NextRequest) {
  const cookieToken = req.cookies.get("aag_session")?.value;
  if (cookieToken) {
    const payload = readSessionPayload(cookieToken);
    if (payload?.id) return payload;
  }
  const auth = req.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    const bearer = auth.slice(7).trim();
    const payload = readSessionPayload(bearer);
    if (payload?.id) return payload;
  }
  return null;
}

async function requirePermissionsAdmin(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session?.id) {
    return {
      error: NextResponse.json(
        { ok: false, error: "กรุณาเข้าสู่ระบบก่อนจัดการสิทธิ์การใช้งาน" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
  const currentUser = await userBy("id", session.id);
  const effectiveUser = currentUser ?? {
    id: session.id,
    role: session.role ?? "employee",
  };

  if (!canManagePermissions(effectiveUser)) {
    return {
      error: NextResponse.json(
        {
          ok: false,
          error: "คุณยังไม่ได้รับสิทธิ์เข้าถึงฟังก์ชันกำหนดสิทธิ์การใช้งาน",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  return { currentUser: effectiveUser };
}

// GET /api/admin/permissions?search=&company=&role=
export async function GET(req: NextRequest) {
  try {
    const auth = await requirePermissionsAdmin(req);
    if (auth.error) return auth.error;

    const search = String(req.nextUrl.searchParams.get("search") || "")
      .trim()
      .toLocaleLowerCase();
    const companyFilter = normalizeCompanyCode(
      req.nextUrl.searchParams.get("company"),
    );
    const roleFilter = String(req.nextUrl.searchParams.get("role") || "all")
      .trim()
      .toLowerCase();

    const [companies, rawUsers, rawCourses] = await Promise.all([
      loadDynamicCompanies(),
      (async (): Promise<User[]> => {
        if (demo) return memory().users;
        try {
          const db = await database();
          return await db
            .collection<User>("users")
            .find({}, { projection: { _id: 0, password: 0 } })
            .toArray();
        } catch {
          return memory().users;
        }
      })(),
      allCourses().catch(() => []),
    ]);

    const courses = rawCourses.map((c) => ({
      id: c.id,
      title: c.title,
      category: c.category || "ทั่วไป",
      company: normalizeCompanyCode(resolveCourseCompany(c)) || "AGE",
      targetRole: c.targetRole || "all",
      lessonsCount: Array.isArray(c.lessons) ? c.lessons.length : 0,
    }));

    const allCompanyIds = companies.map((c) => c.id);

    const mapped = rawUsers.map((u) => {
      const uid = u.id || u.azureId || u.email || "";
      const empId = resolveEmpId(u as User & { employeeCode?: string });
      const name =
        u.name || u.displayName || u.userPrincipalName || u.email || "ผู้ใช้งาน";
      const email = u.email || u.userPrincipalName || "";
      const role = normalizeRole(u.role);
      const company = normalizeCompanyCode(u.companyId || u.company || "") || "AGE";
      const permissions = getEffectivePermissions(u);

      // คำนวณ allowedCompanies เริ่มต้นให้สอดคล้องกับ CompanyContext (แยกชัดเจนระหว่าง [] ที่ถูกปิดสิทธิ์ กับ undefined)
      const hasExplicitCompanies = Array.isArray(u.allowedCompanies);
      const explicitCompanies = sanitizeCompanyCodes(u.allowedCompanies);
      let allowedCompanies: string[];
      if (isSuperAdminRole(u.role)) {
        allowedCompanies = [...allCompanyIds];
      } else if (hasExplicitCompanies) {
        allowedCompanies = explicitCompanies;
      } else if (isAdminRole(u.role)) {
        allowedCompanies = [...allCompanyIds];
      } else {
        allowedCompanies = [company];
      }

      // แยกชัดเจนระหว่าง [] (แอดมินสั่งปิดทั้งหมด) กับ undefined (บัญชีเดิม -> เข้าได้ทุกคอร์ส)
      // พร้อมตัดคอร์สของบริษัทที่ไม่มีสิทธิ์ออกเพื่อไม่ให้เกิดข้อมูลค้าง
      const rawAssignedCourses = Array.isArray(u.assignedCourses)
        ? sanitizeAssignedCourses(u.assignedCourses)
        : ["all"];
      let assignedCourses: string[];
      if (allowedCompanies.length === 0) {
        assignedCourses = [];
      } else if (rawAssignedCourses.includes("all")) {
        assignedCourses = ["all"];
      } else {
        const eligibleSet = new Set(
          filterCoursesByAllowedCompanies(
            courses,
            allowedCompanies,
            allCompanyIds,
          ).map((c) => c.id),
        );
        assignedCourses = rawAssignedCourses.filter((id) =>
          eligibleSet.has(id),
        );
      }

      return {
        id: uid,
        empId,
        name,
        email,
        avatarUrl: typeof u.avatarUrl === "string" ? u.avatarUrl : "",
        avatarSource: normalizeAvatarSource(u.avatarSource),
        role,
        company,
        department: String(u.department || "").trim(),
        jobTitle: String(u.jobTitle || "").trim(),
        permissions,
        allowedCompanies,
        assignedCourses,
      };
    });

    const filtered = mapped.filter((u) => {
      if (
        companyFilter &&
        companyFilter !== "ALL" &&
        u.company !== companyFilter &&
        !u.allowedCompanies.includes(companyFilter)
      ) {
        return false;
      }
      if (roleFilter && roleFilter !== "all" && u.role !== normalizeRole(roleFilter)) {
        return false;
      }
      if (search) {
        const haystack =
          `${u.name} ${u.empId} ${u.email} ${u.department} ${u.company}`.toLocaleLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => a.name.localeCompare(b.name, "th"));
    triggerBackgroundMicrosoftAvatarSync(rawUsers);

    return NextResponse.json(
      {
        ok: true,
        users: filtered,
        totalUsers: mapped.length,
        companies,
        courses,
        permissionFlow: PERMISSION_FLOW,
        permissionFlowGroups: PERMISSION_FLOW_GROUPS,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("GET /api/admin/permissions error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "ไม่สามารถโหลดข้อมูลสิทธิ์ผู้ใช้งานได้",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

// PATCH /api/admin/permissions
// body: { userId, permissions?: string[], allowedCompanies?: string[], assignedCourses?: string[] }
// หรือ  { userIds: string[], permissions?: string[], allowedCompanies?: string[], assignedCourses?: string[] }
export async function PATCH(req: NextRequest) {
  try {
    const auth = await requirePermissionsAdmin(req);
    if (auth.error) return auth.error;

    const body = await req.json().catch(() => ({}));

    const hasPermissions = "permissions" in body && body.permissions !== undefined;
    const hasAllowedCompanies =
      "allowedCompanies" in body && body.allowedCompanies !== undefined;
    const hasAssignedCourses =
      "assignedCourses" in body && body.assignedCourses !== undefined;

    if (!hasPermissions && !hasAllowedCompanies && !hasAssignedCourses) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "กรุณาระบุรายการสิทธิ์ (permissions), บริษัท (allowedCompanies) หรือคอร์สเรียน (assignedCourses)",
        },
        { status: 400 },
      );
    }

    if (hasPermissions && !Array.isArray(body.permissions)) {
      return NextResponse.json(
        { ok: false, error: "รูปแบบรายการสิทธิ์ (permissions) ไม่ถูกต้อง" },
        { status: 400 },
      );
    }

    if (hasAllowedCompanies && !Array.isArray(body.allowedCompanies)) {
      return NextResponse.json(
        {
          ok: false,
          error: "รูปแบบรายชื่อบริษัท (allowedCompanies) ไม่ถูกต้อง",
        },
        { status: 400 },
      );
    }

    if (hasAssignedCourses && !Array.isArray(body.assignedCourses)) {
      return NextResponse.json(
        {
          ok: false,
          error: "รูปแบบรายการคอร์สเรียน (assignedCourses) ไม่ถูกต้อง",
        },
        { status: 400 },
      );
    }

    const basePatchPayload = {
      ...(hasPermissions
        ? { permissions: sanitizePermissions(body.permissions) }
        : {}),
      ...(hasAllowedCompanies
        ? { allowedCompanies: sanitizeCompanyCodes(body.allowedCompanies) }
        : {}),
      ...(hasAssignedCourses
        ? { assignedCourses: sanitizeAssignedCourses(body.assignedCourses) }
        : {}),
    };

    const singleUserId = String(body?.userId || "").trim();
    const needsCompanyCoursePruning = hasAllowedCompanies || hasAssignedCourses;
    const [dynamicCompaniesForPatch, allCourseListForPatch, existingTargetUser] =
      needsCompanyCoursePruning
        ? await Promise.all([
            loadDynamicCompanies(),
            allCourses().catch(() => []),
            !Array.isArray(body?.userIds) && singleUserId
              ? userBy("id", singleUserId)
              : Promise.resolve(null),
          ])
        : [[], [], null];
    const allCompanyIdsForPatch = dynamicCompaniesForPatch.map((c) => c.id);

    const patchPayload = { ...basePatchPayload };
    if (Array.isArray(body?.userIds)) {
      if (
        hasAllowedCompanies &&
        !hasAssignedCourses &&
        patchPayload.allowedCompanies &&
        patchPayload.allowedCompanies.length === 0
      ) {
        patchPayload.assignedCourses = [];
      }
    } else if (existingTargetUser && needsCompanyCoursePruning) {
      const nextEffectiveCompanies = hasAllowedCompanies
        ? isSuperAdminRole(existingTargetUser.role)
          ? allCompanyIdsForPatch
          : (patchPayload.allowedCompanies ?? [])
        : resolveEffectiveAllowedCompanies(
            existingTargetUser,
            allCompanyIdsForPatch,
          );

      if (hasAssignedCourses && patchPayload.assignedCourses) {
        patchPayload.assignedCourses = pruneAssignedCoursesForAllowedCompanies(
          patchPayload.assignedCourses,
          nextEffectiveCompanies,
          allCourseListForPatch,
          allCompanyIdsForPatch,
        );
      } else if (hasAllowedCompanies && !hasAssignedCourses) {
        const prevEffectiveCompanies = resolveEffectiveAllowedCompanies(
          existingTargetUser,
          allCompanyIdsForPatch,
        );
        patchPayload.assignedCourses = syncAssignedCoursesForCompanyChange({
          prevAllowedCompanies: prevEffectiveCompanies,
          nextAllowedCompanies: nextEffectiveCompanies,
          prevAssignedCourses: existingTargetUser.assignedCourses,
          allCourses: allCourseListForPatch,
          allCompanyIds: allCompanyIdsForPatch,
          unlockAllOnFullCompanies:
            nextEffectiveCompanies !== null &&
            hasAllCompaniesAccess(nextEffectiveCompanies, allCompanyIdsForPatch),
        });
      }
    }

    // สร้างเนื้อหาการแจ้งเตือนแบบเฉพาะเจาะจงตามส่วนที่เปลี่ยนแปลง
    const buildPermissionNotification = (): NotificationPayload => {
      const companiesText =
        patchPayload.allowedCompanies && patchPayload.allowedCompanies.length > 0
          ? patchPayload.allowedCompanies.join(", ")
          : "";

      if (hasAllowedCompanies && !hasPermissions && !hasAssignedCourses) {
        return {
          title: "อัปเดตสิทธิ์เข้าถึงบริษัท",
          message: companiesText
            ? `คุณได้รับสิทธิ์เข้าถึงพื้นที่เรียนรู้บริษัท ${companiesText}`
            : "ผู้ดูแลระบบได้ปรับปรุงสิทธิ์เข้าถึงพื้นที่เรียนรู้บริษัทของคุณ",
          type: "permission",
          link: "/",
        };
      }

      if (hasAssignedCourses && !hasPermissions && !hasAllowedCompanies) {
        return {
          title: "อัปเดตสิทธิ์เข้าเรียนคอร์ส",
          message: "ผู้ดูแลระบบได้อัปเดตสิทธิ์การเข้าเรียนคอร์สของคุณ",
          type: "permission",
          link: "/?view=catalog",
        };
      }

      if (hasPermissions && !hasAllowedCompanies && !hasAssignedCourses) {
        return {
          title: "อัปเดตสิทธิ์การใช้งาน",
          message: "ผู้ดูแลระบบได้อัปเดตสิทธิ์การเข้าถึงเมนูของคุณ",
          type: "permission",
          link: "/",
        };
      }

      const parts: string[] = [];
      if (hasPermissions) {
        parts.push("ผู้ดูแลระบบได้อัปเดตสิทธิ์การเข้าถึงเมนูของคุณ");
      }
      if (hasAllowedCompanies) {
        parts.push(
          companiesText
            ? `คุณได้รับสิทธิ์เข้าถึงพื้นที่เรียนรู้บริษัท ${companiesText}`
            : "ปรับปรุงสิทธิ์เข้าถึงบริษัท",
        );
      }
      if (hasAssignedCourses) {
        parts.push("อัปเดตสิทธิ์การเข้าเรียนคอร์สของคุณ");
      }
      return {
        title: "อัปเดตสิทธิ์การใช้งาน",
        message: parts.join(" • "),
        type: "permission",
        link: hasAssignedCourses && !hasPermissions ? "/?view=catalog" : "/",
      };
    };

    const notificationPayload = buildPermissionNotification();

    // รองรับ Bulk Update หลายคนพร้อมกัน
    if (Array.isArray(body?.userIds)) {
      const userIds: string[] = body.userIds
        .map((id: unknown) => String(id || "").trim())
        .filter(Boolean);
      if (userIds.length === 0) {
        return NextResponse.json(
          { ok: false, error: "กรุณาเลือกผู้ใช้งานอย่างน้อย 1 คน" },
          { status: 400 },
        );
      }

      const bulkRes = await updateUsersAccessBulk(userIds, patchPayload);
      if (!bulkRes.ok) {
        return NextResponse.json(
          { ok: false, error: "ไม่พบผู้ใช้งานที่ต้องการอัปเดตสิทธิ์ในระบบ" },
          { status: 404 },
        );
      }

      await createBulkNotifications(userIds, notificationPayload);

      return NextResponse.json(
        {
          ok: true,
          userIds,
          updatedCount: bulkRes.updatedCount,
          ...(bulkRes.permissions !== undefined
            ? { permissions: bulkRes.permissions }
            : {}),
          ...(bulkRes.allowedCompanies !== undefined
            ? { allowedCompanies: bulkRes.allowedCompanies }
            : {}),
          ...(bulkRes.assignedCourses !== undefined
            ? { assignedCourses: bulkRes.assignedCourses }
            : {}),
          message: `บันทึกสิทธิ์ผู้ใช้งาน ${bulkRes.updatedCount} คนเรียบร้อยแล้ว`,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const userId = String(body?.userId || "").trim();
    if (!userId) {
      return NextResponse.json(
        { ok: false, error: "กรุณาระบุรหัสผู้ใช้งาน (userId)" },
        { status: 400 },
      );
    }

    const result = await updateUserAccess(userId, patchPayload);

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: "ไม่พบผู้ใช้งานที่ต้องการอัปเดตสิทธิ์ในระบบ" },
        { status: 404 },
      );
    }

    await createNotification({
      userId,
      ...notificationPayload,
    });

    return NextResponse.json(
      {
        ok: true,
        userId,
        ...(result.permissions !== undefined
          ? { permissions: result.permissions }
          : {}),
        ...(result.allowedCompanies !== undefined
          ? { allowedCompanies: result.allowedCompanies }
          : {}),
        ...(result.assignedCourses !== undefined
          ? { assignedCourses: result.assignedCourses }
          : {}),
        message: "บันทึกและอนุมัติสิทธิ์การใช้งานเรียบร้อยแล้ว",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("PATCH /api/admin/permissions error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "ไม่สามารถบันทึกสิทธิ์การใช้งานได้",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
