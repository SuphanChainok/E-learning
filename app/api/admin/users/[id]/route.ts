import { NextResponse, type NextRequest } from "next/server";
import {
  hashPasswordBcrypt,
  readSessionPayload,
} from "../../../../../lib/security.ts";
import {
  allCourses,
  createAdminPasswordLinkToken,
  deleteUser,
  getUserProgressByIds,
  hasConfiguredPassword,
  hasUserLearningHistory,
  USER_DELETE_BLOCK_ERROR,
  loadAllCompanyOptions,
  recordUserLastEmailSent,
  sanitizeCompanyCodes,
  updateAdminUserSettings,
  userBy,
  type AdminUserSettingsPatch,
} from "../../../../../lib/store.ts";
import { courseProgress } from "../../../../../lib/course-progress.ts";
import {
  getRoleLabel,
  isAdminRole,
  normalizeAvatarSource,
  normalizeCompanyCode,
  normalizeRole,
  resolveCourseCompany,
  type User,
} from "../../../../../lib/types.ts";
import {
  getDefaultPermissionsForRole,
  hasAllCompaniesAccess,
  hasPermission,
  isSuperAdminRole,
  resolveEffectiveAllowedCompanies,
  syncAssignedCoursesForCompanyChange,
} from "../../../../../lib/permissions.ts";
import { createNotification } from "../../../../../lib/notifications.ts";
import {
  buildPasswordLinkEmailHtml,
  resolveAppBaseUrl,
  sendProjectEmail,
} from "../../../../../lib/mailer.ts";
import { ensureMicrosoftAvatar } from "../../../../../lib/microsoft-avatar-sync.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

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

async function requireUsersAdmin(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session?.id) {
    return {
      error: NextResponse.json(
        { ok: false, error: "กรุณาเข้าสู่ระบบก่อนดำเนินการ" },
        { status: 401, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const currentUser = await userBy("id", session.id);
  if (currentUser && currentUser.isActive === false) {
    return {
      error: NextResponse.json(
        {
          ok: false,
          error:
            "บัญชีผู้ใช้งานนี้ถูกปิดการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ",
        },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const effectiveUser = currentUser ?? {
    id: session.id,
    role: session.role ?? "employee",
  };

  const canAdminUsers =
    isSuperAdminRole(effectiveUser.role) ||
    isAdminRole(effectiveUser.role) ||
    hasPermission(effectiveUser, "manage_users");

  if (!canAdminUsers) {
    return {
      error: NextResponse.json(
        {
          ok: false,
          error: "เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถจัดการตั้งค่าผู้ใช้งานได้",
        },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  return { currentUser: effectiveUser };
}

function sanitizeAdminUserDetail(u: User, allCompanyIds: string[]) {
  const rawWithLegacy = u as User & { passwordHash?: string | null };
  const hasPassword = hasConfiguredPassword(rawWithLegacy);
  const primaryCompany =
    normalizeCompanyCode(u.companyId || u.company || "") || "AGE";

  let allowedCompanies: string[];
  if (Array.isArray(u.allowedCompanies)) {
    allowedCompanies = sanitizeCompanyCodes(u.allowedCompanies);
  } else if (isSuperAdminRole(u.role) || isAdminRole(u.role)) {
    allowedCompanies = [...allCompanyIds];
  } else {
    allowedCompanies = [primaryCompany];
  }

  return {
    id: u.id || u.azureId || u.username || u.email || "",
    username: u.username || "",
    empId: u.empId || u.employeeId || "",
    employeeId: u.employeeId || u.empId || "",
    name:
      u.name ||
      u.displayName ||
      u.username ||
      u.userPrincipalName ||
      u.email ||
      "ผู้ใช้งาน",
    email: u.email || u.userPrincipalName || "",
    avatarUrl: typeof u.avatarUrl === "string" ? u.avatarUrl : "",
    avatarSource: normalizeAvatarSource(u.avatarSource),
    avatarSyncedAt: u.avatarSyncedAt ?? null,
    jobTitle: u.jobTitle ?? "",
    department: u.department ?? "",
    phone: u.phone ?? "",
    branch: u.branch ?? "",
    managerEmail: u.managerEmail ?? "",
    adminNote: u.adminNote ?? "",
    isActive: u.isActive !== false,
    role: normalizeRole(u.role),
    company: primaryCompany,
    companyId: primaryCompany,
    allowedCompanies,
    hasPassword,
    azureId: u.azureId || "",
    authSource: u.azureId ? ("Azure Sync" as const) : ("Manual" as const),
    createdAt: u.createdAt ?? null,
    updatedAt: u.updatedAt ?? null,
    lastLoginAt: u.lastLoginAt ?? null,
    lastEmailSentAt: u.lastEmailSentAt ?? null,
  };
}

// GET /api/admin/users/[id]
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireUsersAdmin(req);
    if (auth.error) return auth.error;

    const { id } = await context.params;
    const targetId = decodeURIComponent(id || "").trim();
    if (!targetId) {
      return NextResponse.json(
        { ok: false, error: "ไม่พบรหัสผู้ใช้งาน" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const [targetUser, companies, courses] = await Promise.all([
      userBy("id", targetId),
      loadAllCompanyOptions(),
      allCourses().catch(() => []),
    ]);

    if (!targetUser) {
      return NextResponse.json(
        { ok: false, error: "ไม่พบข้อมูลผู้ใช้งานในระบบ" },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    // ดึงรูปโปรไฟล์จาก Microsoft อัตโนมัติ (เฉพาะบัญชี Azure Sync ที่ยังไม่เคยเช็กหรือเกิน 24 ชม. และไม่ได้อัปโหลดรูปเอง)
    const syncedTargetUser = await ensureMicrosoftAvatar(targetUser);

    const allCompanyIds = companies.map((c) => c.id);
    const sanitizedUser = sanitizeAdminUserDetail(syncedTargetUser, allCompanyIds);

    // เติมรหัสบริษัทที่ผู้ใช้อาจมีอยู่แล้วแต่ไม่อยู่ในรายการตั้งต้น
    const companyMap = new Map(companies.map((c) => [c.id, c]));
    for (const code of [
      sanitizedUser.company,
      ...sanitizedUser.allowedCompanies,
    ]) {
      const norm = normalizeCompanyCode(code);
      if (norm && !companyMap.has(norm)) {
        companyMap.set(norm, {
          id: norm,
          name: norm,
          shortName: norm,
          badge: norm,
          themeColor: "emerald",
        });
      }
    }

    const userProgress = await getUserProgressByIds(
      [targetUser.id, targetUser.azureId || ""].filter(Boolean),
    );
    const courseMap = new Map(courses.map((c) => [c.id, c]));

    const passedCourses = userProgress
      .filter((p) => Boolean(p.passed))
      .map((p) => {
        const course = courseMap.get(p.courseId);
        return {
          courseId: p.courseId,
          title: course?.title || p.courseId,
          category: course?.category || "ทั่วไป",
          company: course
            ? normalizeCompanyCode(resolveCourseCompany(course)) || "AGE"
            : sanitizedUser.company,
          completedAt: p.completedAt || p.updatedAt || null,
          quizScore: typeof p.quizScore === "number" ? p.quizScore : null,
          quizTotal: typeof p.quizTotal === "number" ? p.quizTotal : null,
        };
      })
      .sort((a, b) => {
        const tA = a.completedAt ? new Date(a.completedAt).getTime() : 0;
        const tB = b.completedAt ? new Date(b.completedAt).getTime() : 0;
        return tB - tA;
      });

    const inProgressCourses = userProgress
      .filter(
        (p) =>
          !p.passed &&
          ((Array.isArray(p.completed) && p.completed.length > 0) ||
            (Array.isArray(p.videoProgress) && p.videoProgress.length > 0) ||
            (Array.isArray(p.pdfProgress) && p.pdfProgress.length > 0)),
      )
      .map((p) => {
        const course = courseMap.get(p.courseId);
        const totalLessons = course?.lessons?.length ?? 0;
        const completedLessons = Array.isArray(p.completed)
          ? p.completed.length
          : 0;
        const calc = course ? courseProgress(course, p) : null;
        const fallbackPercent =
          totalLessons > 0
            ? Math.min(99, Math.round((completedLessons / totalLessons) * 100))
            : 0;
        return {
          courseId: p.courseId,
          title: course?.title || p.courseId,
          category: course?.category || "ทั่วไป",
          company: course
            ? normalizeCompanyCode(resolveCourseCompany(course)) || "AGE"
            : sanitizedUser.company,
          progressPercent: calc ? calc.percent : fallbackPercent,
          completedLessons,
          totalLessons,
          updatedAt: p.updatedAt || null,
        };
      })
      .sort((a, b) => {
        const tA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const tB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return tB - tA;
      });

    return NextResponse.json(
      {
        ok: true,
        user: sanitizedUser,
        companies: Array.from(companyMap.values()),
        learningSummary: {
          passedCount: passedCourses.length,
          inProgressCount: inProgressCourses.length,
          passedCourses,
          inProgressCourses,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("GET /api/admin/users/[id] error:", error);
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "ไม่สามารถโหลดข้อมูลผู้ใช้งานได้",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

// PATCH /api/admin/users/[id]
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireUsersAdmin(req);
    if (auth.error) return auth.error;

    const { id } = await context.params;
    const targetId = decodeURIComponent(id || "").trim();
    if (!targetId) {
      return NextResponse.json(
        { ok: false, error: "ไม่พบรหัสผู้ใช้งาน" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const [existingUser, companies] = await Promise.all([
      userBy("id", targetId),
      loadAllCompanyOptions(),
    ]);

    if (!existingUser) {
      return NextResponse.json(
        { ok: false, error: "ไม่พบข้อมูลผู้ใช้งานในระบบ" },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    const body = (await req.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const isSelf =
      existingUser.id === auth.currentUser.id ||
      targetId === auth.currentUser.id;

    const patch: AdminUserSettingsPatch = {};

    // 1. ข้อมูลทั่วไป (Profile) — อีเมลเป็น Read-only เพื่อป้องกันกระทบ Azure Sync
    if ("name" in body && body.name !== undefined) {
      const trimmedName = String(body.name || "").trim();
      if (!trimmedName) {
        return NextResponse.json(
          { ok: false, error: "กรุณาระบุชื่อ-นามสกุลผู้ใช้งาน" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      patch.name = trimmedName.slice(0, 100);
    }

    if ("jobTitle" in body) {
      const trimmed =
        body.jobTitle === null || body.jobTitle === undefined
          ? ""
          : String(body.jobTitle).trim();
      patch.jobTitle = trimmed ? trimmed.slice(0, 120) : null;
    }

    if ("department" in body) {
      const trimmed =
        body.department === null || body.department === undefined
          ? ""
          : String(body.department).trim();
      patch.department = trimmed ? trimmed.slice(0, 120) : null;
    }

    if ("employeeId" in body) {
      const trimmed =
        body.employeeId === null || body.employeeId === undefined
          ? ""
          : String(body.employeeId).trim();
      patch.employeeId = trimmed ? trimmed.slice(0, 60) : null;
    }

    if ("phone" in body) {
      const trimmed =
        body.phone === null || body.phone === undefined
          ? ""
          : String(body.phone).trim();
      patch.phone = trimmed ? trimmed.slice(0, 30) : null;
    }

    if ("branch" in body) {
      const trimmed =
        body.branch === null || body.branch === undefined
          ? ""
          : String(body.branch).trim();
      patch.branch = trimmed ? trimmed.slice(0, 120) : null;
    }

    if ("managerEmail" in body) {
      const trimmed =
        body.managerEmail === null || body.managerEmail === undefined
          ? ""
          : String(body.managerEmail).trim().toLowerCase();
      if (trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        return NextResponse.json(
          { ok: false, error: "รูปแบบอีเมลผู้บังคับบัญชาไม่ถูกต้อง" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      patch.managerEmail = trimmed ? trimmed.slice(0, 150) : null;
    }

    if ("adminNote" in body) {
      const trimmed =
        body.adminNote === null || body.adminNote === undefined
          ? ""
          : String(body.adminNote).trim();
      patch.adminNote = trimmed ? trimmed.slice(0, 2000) : null;
    }

    if ("isActive" in body && typeof body.isActive === "boolean") {
      if (isSelf && body.isActive === false) {
        return NextResponse.json(
          { ok: false, error: "ไม่สามารถปิดการใช้งานบัญชีของตนเองได้" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      patch.isActive = body.isActive;
    }

    // 2. ระดับสิทธิ์ (Role)
    const prevRole = normalizeRole(existingUser.role);
    let roleChanged = false;
    if ("role" in body && body.role !== undefined) {
      const rawRole = String(body.role || "").trim().toLowerCase();
      if (
        ![
          "employee",
          "manager",
          "admin",
          "learner",
          "student",
          "instructor",
          "super_admin",
        ].includes(rawRole)
      ) {
        return NextResponse.json(
          { ok: false, error: "ระดับสิทธิ์ (Role) ไม่ถูกต้อง" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      const nextRole = normalizeRole(rawRole);
      if (isSelf && nextRole !== "admin" && prevRole === "admin") {
        return NextResponse.json(
          { ok: false, error: "ไม่สามารถลดระดับสิทธิ์บัญชีของตนเองได้" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      patch.role = nextRole;
      if (nextRole !== prevRole) {
        roleChanged = true;
        patch.permissions = getDefaultPermissionsForRole(nextRole);
      }
    }

    // 3. สังกัดบริษัทหลายบริษัท (allowedCompanies + primary company/companyId)
    const allCompanyIds = companies.map((c) => c.id);
    let companiesChanged = false;
    if ("allowedCompanies" in body && body.allowedCompanies !== undefined) {
      if (!Array.isArray(body.allowedCompanies)) {
        return NextResponse.json(
          { ok: false, error: "รูปแบบรายชื่อบริษัทไม่ถูกต้อง" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      const cleanedCompanies = sanitizeCompanyCodes(body.allowedCompanies);
      patch.allowedCompanies = cleanedCompanies;

      const requestedPrimary =
        typeof body.company === "string"
          ? normalizeCompanyCode(body.company)
          : "";
      const existingPrimary = normalizeCompanyCode(
        existingUser.companyId || existingUser.company || "",
      );

      if (cleanedCompanies.length > 0) {
        const nextPrimary =
          requestedPrimary && cleanedCompanies.includes(requestedPrimary)
            ? requestedPrimary
            : existingPrimary && cleanedCompanies.includes(existingPrimary)
              ? existingPrimary
              : cleanedCompanies[0];
        patch.company = nextPrimary;
        patch.companyId = nextPrimary;
      }

      const prevEffective = resolveEffectiveAllowedCompanies(
        existingUser,
        allCompanyIds,
      );
      const prevSet = new Set(prevEffective ?? []);
      const isDiff =
        prevEffective === null ||
        prevSet.size !== cleanedCompanies.length ||
        cleanedCompanies.some((c) => !prevSet.has(c));

      if (isDiff) {
        companiesChanged = true;
        const courses = await allCourses().catch(() => []);
        patch.assignedCourses = syncAssignedCoursesForCompanyChange({
          prevAllowedCompanies: prevEffective,
          nextAllowedCompanies: cleanedCompanies,
          prevAssignedCourses: existingUser.assignedCourses,
          allCourses: courses,
          allCompanyIds,
          unlockAllOnFullCompanies: hasAllCompaniesAccess(
            cleanedCompanies,
            allCompanyIds,
          ),
        });
      }
    }

    // 4. รหัสผ่าน (ตั้งใหม่ด้วย bcrypt หรือ ล้างรหัสผ่าน)
    const rawNewPassword =
      typeof body.newPassword === "string" ? body.newPassword : "";
    const clearPassword = body.clearPassword === true;

    if (rawNewPassword.length > 0) {
      if (rawNewPassword.length < 6) {
        return NextResponse.json(
          { ok: false, error: "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      if (rawNewPassword.length > 128) {
        return NextResponse.json(
          { ok: false, error: "รหัสผ่านใหม่ต้องมีความยาวไม่เกิน 128 ตัวอักษร" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      patch.passwordHashBcrypt = await hashPasswordBcrypt(rawNewPassword);
    } else if (clearPassword) {
      patch.clearPassword = true;
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json(
        { ok: false, error: "ไม่มีข้อมูลที่ต้องการอัปเดต" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const updateRes = await updateAdminUserSettings(targetId, patch);
    if (!updateRes.ok || !updateRes.user) {
      return NextResponse.json(
        { ok: false, error: "ไม่สามารถบันทึกการเปลี่ยนแปลงได้" },
        { status: 500, headers: NO_STORE_HEADERS },
      );
    }

    // ส่งแจ้งเตือนให้ผู้ใช้หากมีการเปลี่ยนสิทธิ์หรือบริษัท
    if (roleChanged && patch.role) {
      await createNotification({
        userId: updateRes.user.id,
        title: "อัปเดตสิทธิ์การใช้งาน",
        message: `ผู้ดูแลระบบได้ปรับบทบาทของคุณเป็น ${getRoleLabel(patch.role)}`,
        type: "permission",
        link: "/",
      }).catch(() => {});
    } else if (companiesChanged && patch.allowedCompanies) {
      const companiesLabel = patch.allowedCompanies.join(", ");
      await createNotification({
        userId: updateRes.user.id,
        title: "อัปเดตสิทธิ์เข้าถึงบริษัท",
        message: companiesLabel
          ? `ผู้ดูแลระบบได้อัปเดตสังกัดบริษัทของคุณเป็น ${companiesLabel}`
          : "ผู้ดูแลระบบได้ปรับปรุงสิทธิ์เข้าถึงบริษัทของคุณ",
        type: "permission",
        link: "/",
      }).catch(() => {});
    }

    const sanitizedUser = sanitizeAdminUserDetail(
      updateRes.user,
      allCompanyIds,
    );

    const successMessage = patch.clearPassword
      ? "ล้างรหัสผ่านเรียบร้อยแล้ว ผู้ใช้งานสามารถตั้งรหัสผ่านครั้งแรกใหม่ได้"
      : patch.passwordHashBcrypt
        ? "บันทึกข้อมูลและตั้งรหัสผ่านใหม่เรียบร้อยแล้ว"
        : "บันทึกการเปลี่ยนแปลงเรียบร้อยแล้ว";

    return NextResponse.json(
      {
        ok: true,
        user: sanitizedUser,
        message: successMessage,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("PATCH /api/admin/users/[id] error:", error);
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "เกิดข้อผิดพลาดในการบันทึกข้อมูลผู้ใช้งาน",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

// POST /api/admin/users/[id] — ส่งลิงก์ตั้งรหัสผ่านทางอีเมล
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  let targetLogId = "";
  try {
    const auth = await requireUsersAdmin(req);
    if (auth.error) return auth.error;

    const { id } = await context.params;
    const targetId = decodeURIComponent(id || "").trim();
    targetLogId = targetId;
    if (!targetId) {
      return NextResponse.json(
        { ok: false, error: "ไม่พบรหัสผู้ใช้งาน" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    console.log(
      `[AdminSendPasswordLink] แอดมิน userId="${auth.currentUser.id}" สั่งส่งลิงก์ตั้งรหัสผ่านให้ targetId="${targetId}"`,
    );

    const tokenResult = await createAdminPasswordLinkToken(targetId);
    if (!tokenResult.ok) {
      console.warn(
        `[AdminSendPasswordLink] ไม่พบผู้ใช้หรืออีเมลไม่ถูกต้อง -> targetId="${targetId}" error="${tokenResult.error}"`,
      );
      return NextResponse.json(
        { ok: false, error: tokenResult.error },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    const { token, expiresMinutes, mode, user } = tokenResult;
    const recipientEmail = (user.email || user.userPrincipalName || "")
      .trim()
      .toLowerCase();

    console.log(
      `[AdminSendPasswordLink] พบผู้ใช้ใน DB -> userId="${user.id}" email="${recipientEmail}" azureId="${user.azureId || "-"}" mode="${mode}"`,
    );

    const baseUrl = resolveAppBaseUrl(req);
    const actionUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}&mode=${mode}`;
    const subject =
      mode === "setup"
        ? "[AGE Group Learning] ลิงก์ตั้งรหัสผ่านสำหรับเข้าใช้งานระบบ"
        : "[AGE Group Learning] ลิงก์สำหรับตั้งรหัสผ่านใหม่";
    const html = buildPasswordLinkEmailHtml({
      userName: user.name || recipientEmail,
      actionUrl,
      mode,
      expiresMinutes,
      triggeredByAdmin: true,
    });
    const text = `สวัสดีคุณ ${user.name || recipientEmail}\n\nกรุณาคลิกลิงก์ด้านล่างเพื่อตั้งรหัสผ่าน (หมดอายุภายใน ${expiresMinutes} นาที):\n${actionUrl}`;

    const mailResult = await sendProjectEmail({
      to: recipientEmail,
      subject,
      text,
      html,
      tag: `Admin Password Link (${mode})`,
      debugLink: actionUrl,
    });

    const sentAt = await recordUserLastEmailSent(user.id);

    return NextResponse.json(
      {
        ok: true,
        emailSent: mailResult.sent,
        mode,
        email: recipientEmail,
        lastEmailSentAt: sentAt.toISOString(),
        message: mailResult.sent
          ? `ส่งลิงก์ตั้งรหัสผ่านไปยัง ${recipientEmail} เรียบร้อยแล้ว`
          : `สร้างลิงก์ตั้งรหัสผ่านสำหรับ ${recipientEmail} แล้ว (ยังไม่ได้ตั้งค่า SMTP/Gmail จึงแสดงลิงก์ใน Server Log)`,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error(
      `[AdminSendPasswordLink] ส่งลิงก์ตั้งรหัสผ่านไม่สำเร็จ -> targetId="${targetLogId}"`,
      error,
    );
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? `เกิดข้อผิดพลาดในการส่งลิงก์ตั้งรหัสผ่านทางอีเมล: ${error.message}`
            : "เกิดข้อผิดพลาดในการส่งลิงก์ตั้งรหัสผ่านทางอีเมล",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

// DELETE /api/admin/users/[id] — อนุญาตให้ผู้ดูแลระบบ (Admin) ลบบัญชีได้เฉพาะบัญชีที่ยังไม่มีประวัติการเข้าสู่ระบบ (lastLoginAt) เท่านั้น
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireUsersAdmin(req);
    if (auth.error) return auth.error;

    // 1. ตรวจสอบว่าเป็นผู้ดูแลระบบ (Admin) เท่านั้น
    if (!isAdminRole(auth.currentUser.role)) {
      return NextResponse.json(
        {
          ok: false,
          error: "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถลบบัญชีผู้ใช้งานได้",
        },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }

    const { id } = await context.params;
    const targetUserId = decodeURIComponent(id || "").trim();
    if (!targetUserId) {
      return NextResponse.json(
        { ok: false, error: "ไม่พบรหัสผู้ใช้งาน" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    // 2. ห้ามลบบัญชีของตัวเอง
    if (targetUserId === auth.currentUser.id) {
      return NextResponse.json(
        { ok: false, error: "ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const existingUser = await userBy("id", targetUserId);
    if (!existingUser) {
      return NextResponse.json(
        { ok: false, error: "ไม่พบข้อมูลผู้ใช้งานในระบบ" },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    if (existingUser.id === auth.currentUser.id) {
      return NextResponse.json(
        { ok: false, error: "ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    // 3. ตรวจสอบประวัติการเข้าสู่ระบบ (lastLoginAt) และประวัติการเรียน/สอบ/ใบประกาศฯ แบบ Global ทุกบริษัท (ไม่กรอง companyId)
    const hasLoggedIn = Boolean(existingUser.lastLoginAt);
    const hasLearningHistory = hasLoggedIn
      ? true
      : await hasUserLearningHistory(existingUser);
    if (hasLoggedIn || hasLearningHistory) {
      return NextResponse.json(
        {
          ok: false,
          error: USER_DELETE_BLOCK_ERROR,
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    // 4. ยังไม่เคยเข้าสู่ระบบและไม่มีประวัติการเรียนในทุกบริษัท -> ลบผู้ใช้งานจาก collection users และลบไฟล์รูปโปรไฟล์บนดิสก์ (ถ้ามี)
    await deleteUser(existingUser.id, existingUser.avatarUrl);
    return NextResponse.json(
      {
        ok: true,
        deletedUserId: existingUser.id,
        message: "ลบบัญชีผู้ใช้งานเรียบร้อยแล้ว",
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("DELETE /api/admin/users/[id] error:", error);
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "เกิดข้อผิดพลาดในการลบผู้ใช้งาน",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
