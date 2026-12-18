import {
  type User,
  type Role,
  type Company,
  type Course,
  type CourseData,
  COURSE_CATEGORIES,
  normalizeRole,
  normalizeCompanyCode,
  getUserPrimaryCompany,
  hasSelectedCompany,
  getRoleLabel,
  canManageCourses,
  isAdminRole,
  resolveCourseCompany,
  resolveCoursePassingScore,
  resolveCertificateSignatory,
} from "../../../lib/types.ts";
import {
  createNotification,
  notifyCourseAudience,
} from "../../../lib/notifications.ts";
import {
  getEffectivePermissions,
  hasAnyAdminPermission,
  hasPermission,
  isCompanyAllowedForUser,
  resolveEffectiveAllowedCompanies,
} from "../../../lib/permissions.ts";
import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { join } from "node:path";
import {
  allCourses,
  courseById,
  userBy,
  findUserForLogin,
  addUser,
  syncMicrosoftLoginUser,
  getProgress,
  saveProgress,
  getCompanySignatoryDefaults,
  saveVideoProgress,
  savePdfProgress,
  mutateCourse,
  updateUserRole,
  updateUserCourses,
  updateUserAvatar,
  updateUserAvatarSyncState,
  deleteUser,
  report,
  evaluateUserDeletionEligibility,
  hasConfiguredPassword,
  throttle,
  demo,
  fallbackMode,
  database,
  activateDemoFallback,
  dbLastError,
  createPasswordResetToken,
  recordUserLastEmailSent,
  recordUserLastLogin,
} from "../../../lib/store.ts";
import {
  buildPasswordLinkEmailHtml,
  resolveAppBaseUrl,
  sendProjectEmail,
} from "../../../lib/mailer.ts";
import { publicCourse } from "../../../lib/data.ts";
import { isGoogleDriveVideoUrl } from "../../../lib/video-url.ts";
import {
  hashPassword,
  hashPasswordBcrypt,
  verifyPassword,
  signSession,
  readSession,
  readSessionPayload,
  signOAuthState,
  readOAuthState,
  validateCourse,
} from "../../../lib/security.ts";
import {
  companyExistsInSystem,
  loadLiveCompanyIds,
} from "../../../lib/company-service.ts";
import {
  getMicrosoftAuthorizeUrl,
  exchangeMicrosoftCodeForAuth,
  fetchMicrosoftProfilePhoto,
} from "../../../lib/microsoftGraph.ts";
import { saveMicrosoftUserAvatar } from "../../../lib/avatar.ts";
import {
  ensureMicrosoftAvatar,
  triggerBackgroundMicrosoftAvatarSync,
} from "../../../lib/microsoft-avatar-sync.ts";
import { normalizeAvatarSource } from "../../../lib/types.ts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

function getPublicBaseUrl(req: NextRequest): string {
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const fwdProto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  const hostHeader = req.headers.get("host")?.trim();
  if (hostHeader) {
    const isTunnelHost =
      hostHeader.endsWith(".loca.lt") ||
      hostHeader.endsWith(".lhr.life") ||
      hostHeader.endsWith(".localhost.run") ||
      hostHeader.endsWith(".pinggy.link") ||
      hostHeader.endsWith(".trycloudflare.com");
    const proto =
      isTunnelHost || new URL(req.url).protocol === "https:"
        ? "https"
        : "http";
    return `${proto}://${hostHeader}`;
  }
  const envUrl = (
    process.env.NEXTAUTH_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  if (envUrl) {
    return envUrl;
  }
  return new URL(req.url).origin;
}

function isHttpsRequest(req: NextRequest): boolean {
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (fwdProto) return fwdProto === "https";
  return new URL(req.url).protocol === "https:";
}

function isAllowedOrigin(req: NextRequest, originHeader: string | null): boolean {
  if (!originHeader) return true;
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const hostHeader = (req.headers.get("host") || "").toLowerCase();
    const fwdHost = (
      req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || ""
    ).toLowerCase();
    if (originHost === hostHeader || (fwdHost && originHost === fwdHost)) {
      return true;
    }
    for (const envVar of [
      process.env.NEXTAUTH_URL,
      process.env.NEXT_PUBLIC_API_URL,
      process.env.NEXT_PUBLIC_SITE_URL,
    ]) {
      if (envVar) {
        try {
          if (new URL(envVar).host.toLowerCase() === originHost) return true;
        } catch {}
      }
    }
    if (
      originHost.endsWith(".loca.lt") ||
      originHost.endsWith(".lhr.life") ||
      originHost.endsWith(".localhost.run") ||
      originHost.endsWith(".pinggy.link") ||
      originHost.endsWith(".trycloudflare.com")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isCourseTargetMatch(
  targetRole: string | undefined,
  userRole: Role,
): boolean {
  const normUser = normalizeRole(userRole);
  if (!targetRole || targetRole === "all") return true;
  if (targetRole === "learner" || targetRole === "employee")
    return normUser === "employee";
  return targetRole === normUser;
}

function resolveEffectiveCompanyForUser(user: User, companyQuery: string): string {
  const userCompany = normalizeCompanyCode(user.companyId || user.company || "");
  if (isAdminRole(user.role)) {
    return companyQuery || userCompany || "AGE";
  }
  const effectiveAllowed = resolveEffectiveAllowedCompanies(user);
  if (effectiveAllowed === null) {
    return companyQuery || userCompany || "AGE";
  }
  if (effectiveAllowed.length === 0) {
    return "";
  }
  const allowedSet = new Set(effectiveAllowed);
  return companyQuery && allowedSet.has(companyQuery)
    ? companyQuery
    : effectiveAllowed[0] || "";
}

function filterVisibleCoursesForUser(
  all: Course[],
  user: User,
  companyQuery: string,
): Course[] {
  const isSuperAdmin = isAdminRole(user.role);
  const isManager = user.role === "manager";

  if (!isSuperAdmin) {
    const effectiveAllowed = resolveEffectiveAllowedCompanies(user);
    if (effectiveAllowed !== null && effectiveAllowed.length === 0) {
      return [];
    }
  }

  let visible =
    isSuperAdmin || isManager
      ? all
      : all.filter((c) => {
          const roleMatch = isCourseTargetMatch(c.targetRole, user.role);
          const assignedMatch =
            !user.assignedCourses ||
            user.assignedCourses.includes("all") ||
            user.assignedCourses.includes(c.id);
          return roleMatch && assignedMatch;
        });

  if (isSuperAdmin) {
    if (companyQuery) {
      visible = visible.filter((c) => {
        const cCompany = normalizeCompanyCode(
          c.company || c.companyCode || c.companyId || resolveCourseCompany(c),
        );
        return cCompany === companyQuery || cCompany === "ALL";
      });
    }
  } else {
    const effectiveCompany = resolveEffectiveCompanyForUser(user, companyQuery);
    if (!effectiveCompany) {
      return [];
    }
    visible = visible.filter((c) => {
      const cCompany = normalizeCompanyCode(
        c.company || c.companyCode || c.companyId || resolveCourseCompany(c),
      );
      return cCompany === effectiveCompany || cCompany === "ALL";
    });
  }

  return visible;
}

async function loadBootstrapCategoryNames(
  companyCode: string,
  visibleCourses: Course[],
): Promise<string[]> {
  const seen = new Map<string, string>();
  const addName = (raw?: string) => {
    const name = String(raw || "").trim();
    if (!name || name === "ทั้งหมด") return;
    const key = name.replace(/\s+/g, " ").toLocaleLowerCase();
    if (!seen.has(key)) seen.set(key, name);
  };

  for (const def of COURSE_CATEGORIES.slice(1)) addName(def);

  if (!demo) {
    try {
      const db = await database();
      const docs = await db
        .collection("categories")
        .find({}, { projection: { _id: 0, name: 1, companyCode: 1 } })
        .sort({ createdAt: 1 })
        .toArray();
      for (const d of docs as any[]) {
        const itemComp = normalizeCompanyCode(d.companyCode || "ALL") || "ALL";
        if (companyCode && itemComp !== "ALL" && itemComp !== companyCode) continue;
        addName(d.name);
      }
    } catch {
      // non-fatal
    }
  }

  const globalsCat = globalThis as unknown as {
    aagCategories?: Array<{ name: string; companyCode?: string }>;
  };
  for (const item of globalsCat.aagCategories || []) {
    const itemComp = normalizeCompanyCode(item.companyCode || "ALL") || "ALL";
    if (companyCode && itemComp !== "ALL" && itemComp !== companyCode) continue;
    addName(item.name);
  }

  for (const c of visibleCourses) addName(c.category);

  return Array.from(seen.values());
}

/**
 * ตรวจหา lessonId ที่ถูกเพิ่มใหม่หรือถูกแก้ไข เพื่อแนบไปกับลิงก์แจ้งเตือนให้เปิดเข้าบทเรียนนั้นทันที
 */
function resolveUpdatedLessonId(
  existingCourse: Course | null | undefined,
  nextData: CourseData,
  rawBody?: Record<string, unknown>,
): string | undefined {
  const explicitLessonId = String(
    rawBody?.lessonId || rawBody?.updatedLessonId || "",
  ).trim();
  if (
    explicitLessonId &&
    nextData.lessons.some((l) => l.id === explicitLessonId)
  ) {
    return explicitLessonId;
  }

  if (!existingCourse || !Array.isArray(existingCourse.lessons)) {
    return nextData.lessons[0]?.id;
  }

  const prevById = new Map(existingCourse.lessons.map((l) => [l.id, l]));

  // 1. หากมีบทเรียนที่ถูกเพิ่มเข้ามาใหม่ ให้ชี้ไปที่บทเรียนใหม่บทแรกทันที
  const addedLesson = nextData.lessons.find((l) => !prevById.has(l.id));
  if (addedLesson?.id) {
    return addedLesson.id;
  }

  // 2. หากเป็นการแก้ไขเนื้อหา/วิดีโอ/PDF ของบทเรียนเดิม ให้ชี้ไปที่บทเรียนที่มีการเปลี่ยนแปลง
  const modifiedLesson = nextData.lessons.find((l) => {
    const prev = prevById.get(l.id);
    if (!prev) return true;
    return (
      prev.title !== l.title ||
      prev.content !== l.content ||
      (prev.videoUrl || "") !== (l.videoUrl || "") ||
      (prev.pdfUrl || "") !== (l.pdfUrl || "") ||
      (prev.attachmentUrl || "") !== (l.attachmentUrl || "") ||
      prev.minutes !== l.minutes
    );
  });
  if (modifiedLesson?.id) {
    return modifiedLesson.id;
  }

  return nextData.lessons[0]?.id;
}

async function handle(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  let requestedRoute = "";
  try {
    const { path } = await params;
    const route = path.join("/");
    requestedRoute = route;
    const method = req.method;
    if (method !== "GET") {
      const origin = req.headers.get("origin");
      if (!isAllowedOrigin(req, origin))
        return json({ error: "ไม่อนุญาตคำขอจากเว็บไซต์อื่น" }, 403);
      const isUpload =
        route === "admin/upload" ||
        route === "admin/upload-video" ||
        route === "admin/upload-image" ||
        route === "admin/upload-pdf" ||
        route === "upload";
      // ปลดล็อกขนาดไฟล์สำหรับ Endpoint อัปโหลด ส่วนคำขอ JSON ปกติรองรับสูงสุด 10MB
      if (!isUpload) {
        const maxJsonLimit = 10 * 1024 * 1024;
        if (Number(req.headers.get("content-length") || 0) > maxJsonLimit)
          return json({ error: "ข้อมูลใหญ่เกินไป" }, 413);
      }
    }
    const cookieToken = req.cookies.get("aag_session")?.value || "";
    const bearerToken = (req.headers.get("authorization") || "")
      .replace(/^Bearer\s+/i, "")
      .trim();
    const sessionPayload =
      readSessionPayload(cookieToken) || readSessionPayload(bearerToken);
    const uid = sessionPayload?.id || readSession(cookieToken) || readSession(bearerToken);
    const safeUser = (u: User) => ({
      id: u.id,
      ...(u.username ? { username: u.username } : {}),
      name: u.name,
      email: u.email || "",
      avatarUrl: typeof u.avatarUrl === "string" ? u.avatarUrl : "",
      avatarSource: normalizeAvatarSource(u.avatarSource),
      role: normalizeRole(u.role),
      company: u.company,
      companyId: u.companyId,
      allowedCompanies: u.allowedCompanies,
      assignedCourses: u.assignedCourses,
      permissions: getEffectivePermissions(u),
      hasPassword: hasConfiguredPassword(
        u as User & { passwordHash?: string | null },
      ),
      isActive: u.isActive !== false,
    });
    if (route === "auth/me" && method === "GET") {
      if (!uid) {
        return json({ user: null }, 401);
      }
      if (!demo) await database();
      const current = await userBy("id", uid);
      if (!current || current.isActive === false) {
        return json({ user: null }, 401);
      }
      const syncedCurrent = await ensureMicrosoftAvatar(current);
      return json({ ok: true, user: safeUser(syncedCurrent) });
    }
    if (route === "auth/session" && method === "GET") {
      if (!uid) {
        if (!demo) {
          database().catch(() => {});
        }
        return json({
          user: null,
          demo,
          fallback: fallbackMode,
          dbError: dbLastError || null,
        });
      }
      if (!demo) await database();
      const rawSessionUser = await userBy("id", uid);
      if (!rawSessionUser || rawSessionUser.isActive === false) {
        const res = json({
          user: null,
          demo,
          fallback: fallbackMode,
          dbError: dbLastError || null,
        });
        if (rawSessionUser && rawSessionUser.isActive === false) {
          res.cookies.set("aag_session", "", {
            httpOnly: true,
            sameSite: "lax",
            maxAge: 0,
            path: "/",
          });
        }
        return res;
      }
      const user = await ensureMicrosoftAvatar(rawSessionUser);
      const liveCompanyIds = await loadLiveCompanyIds();
      const requestedCompanyQuery = normalizeCompanyCode(
        req.nextUrl.searchParams.get("company"),
      );
      const cookieCompanyCode = normalizeCompanyCode(
        sessionPayload?.company || "",
      );
      const dbUserCompanyCode = normalizeCompanyCode(
        user.companyId || user.company || "",
      );

      // ตรวจสอบว่าบริษัทที่กำลังใช้งาน (จาก Query / Session Cookie / DB) ยังมีอยู่จริงหรือไม่
      const deletedCompanyCode =
        requestedCompanyQuery &&
        requestedCompanyQuery !== "ALL" &&
        !liveCompanyIds.has(requestedCompanyQuery)
          ? requestedCompanyQuery
          : cookieCompanyCode &&
              cookieCompanyCode !== "ALL" &&
              !liveCompanyIds.has(cookieCompanyCode)
            ? cookieCompanyCode
            : dbUserCompanyCode &&
                dbUserCompanyCode !== "ALL" &&
                !liveCompanyIds.has(dbUserCompanyCode)
              ? dbUserCompanyCode
              : "";

      if (deletedCompanyCode) {
        const remainingUserCompanies = Array.isArray(user.allowedCompanies)
          ? user.allowedCompanies
              .map((c) => normalizeCompanyCode(c))
              .filter((c) => Boolean(c) && liveCompanyIds.has(c))
          : [];
        const hasOtherCompanies = isAdminRole(user.role)
          ? liveCompanyIds.size > 0
          : Array.isArray(user.allowedCompanies)
            ? remainingUserCompanies.length > 0
            : liveCompanyIds.size > 0;
        const clearedToken = signSession(
          user.id,
          normalizeRole(user.role),
          null,
        );
        const deletedRes = json(
          {
            ok: false,
            code: "COMPANY_DELETED",
            deletedCompany: deletedCompanyCode,
            error: "ไม่พบพื้นที่การเรียนรู้นี้ — บริษัทนี้ถูกลบออกจากระบบแล้ว",
            hasOtherCompanies,
            availableCompaniesCount: liveCompanyIds.size,
            remainingCompanies: remainingUserCompanies,
          },
          404,
        );
        deletedRes.cookies.set("aag_session", clearedToken, {
          httpOnly: true,
          secure: isHttpsRequest(req),
          sameSite: "lax",
          maxAge: 604800,
          expires: new Date(Date.now() + 7 * 86400000),
          path: "/",
        });
        return deletedRes;
      }

      const userPrimaryCompany = getUserPrimaryCompany(user);
      const refreshedToken = signSession(
        user.id,
        normalizeRole(user.role),
        userPrimaryCompany || null,
      );
      const wantBootstrap = req.nextUrl.searchParams.get("bootstrap") === "1";

      let bootstrapPayload: Record<string, unknown> = {};
      if (wantBootstrap) {
        const companyQuery = requestedCompanyQuery;
        const effectiveCompany = resolveEffectiveCompanyForUser(
          user,
          companyQuery,
        );
        try {
          const [all, userProgress] = await Promise.all([
            allCourses(),
            getProgress(user.id),
          ]);
          const visibleCourses = filterVisibleCoursesForUser(
            all,
            user,
            effectiveCompany,
          );
          const categoryNames = await loadBootstrapCategoryNames(
            effectiveCompany,
            visibleCourses,
          );
          bootstrapPayload = {
            courses: visibleCourses.map(publicCourse),
            progress: userProgress,
            categories: categoryNames,
            activeCompany: effectiveCompany,
          };
        } catch (bootstrapErr) {
          console.warn("Session bootstrap partial fallback:", bootstrapErr);
        }
      }

      const sessionRes = json({
        user: safeUser(user),
        token: refreshedToken,
        needsOnboarding: !hasSelectedCompany(user),
        demo,
        fallback: fallbackMode,
        dbError: dbLastError || null,
        ...bootstrapPayload,
      });
      sessionRes.cookies.set("aag_session", refreshedToken, {
        httpOnly: true,
        secure: isHttpsRequest(req),
        sameSite: "lax",
        maxAge: 604800,
        expires: new Date(Date.now() + 7 * 86400000),
        path: "/",
      });
      return sessionRes;
    }
    const user = uid ? await userBy("id", uid) : null;
    if (route === "auth/logout" && method === "POST") {
      const r = json({ ok: true });
      r.cookies.set("aag_session", "", {
        httpOnly: true,
        sameSite: "lax",
        maxAge: 0,
        path: "/",
      });
      return r;
    }
    if (
      (route === "auth/microsoft" || route === "auth/signin/azure-ad") &&
      method === "GET"
    ) {
      const publicBase = getPublicBaseUrl(req);
      try {
        const redirectUri =
          process.env.AZURE_REDIRECT_URI ||
          `${publicBase}/api/auth/callback/azure-ad`;
        const state = signOAuthState(redirectUri);
        const authorizeUrl = getMicrosoftAuthorizeUrl(redirectUri, state);
        return NextResponse.redirect(authorizeUrl);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "ไม่สามารถเริ่มต้นการเข้าสู่ระบบด้วย Microsoft 365 ได้";
        return NextResponse.redirect(
          new URL("/?error=" + encodeURIComponent(msg), publicBase),
        );
      }
    }
    if (
      [
        "auth/callback/azure-ad",
        "auth/microsoft/callback",
        "auth/callback/microsoft-entra-id",
      ].includes(route) &&
      method === "GET"
    ) {
      const publicBase = getPublicBaseUrl(req);
      try {
        const url = new URL(req.url);
        const oauthError = url.searchParams.get("error");
        const oauthErrorDesc = url.searchParams.get("error_description");
        if (oauthError) {
          return NextResponse.redirect(
            new URL(
              "/?error=" + encodeURIComponent(oauthErrorDesc || oauthError),
              publicBase,
            ),
          );
        }
        const code = url.searchParams.get("code") || "";
        const state = url.searchParams.get("state") || "";
        const stateData = readOAuthState(state);
        if (!code || !stateData) {
          return NextResponse.redirect(
            new URL(
              "/?error=" +
                encodeURIComponent(
                  "เซสชันการเข้าสู่ระบบ Microsoft หมดอายุหรือไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง",
                ),
              publicBase,
            ),
          );
        }
        const { profile, accessToken } = await exchangeMicrosoftCodeForAuth(
          code,
          stateData.redirectUri,
        );
        const account = await syncMicrosoftLoginUser(profile);
        await recordUserLastLogin(account.id);

        // ดึงรูปโปรไฟล์อัตโนมัติจาก Microsoft Graph API เฉพาะกรณีที่ผู้ใช้ยังไม่ได้อัปโหลดรูปเอง
        if (account.avatarSource !== "custom" && accessToken) {
          try {
            const msPhoto = await fetchMicrosoftProfilePhoto(accessToken);
            if (msPhoto?.buffer?.length) {
              const savedAvatar = await saveMicrosoftUserAvatar(
                account.id,
                msPhoto.buffer,
              );
              await updateUserAvatar(
                account.id,
                savedAvatar.avatarUrl,
                "microsoft",
                new Date(),
              );
            } else {
              await updateUserAvatarSyncState(account.id, {
                avatarSyncedAt: new Date(),
              });
            }
          } catch (avatarErr) {
            // ข้ามอย่างเงียบๆ เพื่อไม่ให้กระทบการล็อกอินด้วย Microsoft
            console.warn(
              "[Microsoft Avatar Sync] ข้ามการดึงรูปโปรไฟล์:",
              avatarErr instanceof Error ? avatarErr.message : avatarErr,
            );
          }
        }
        const msPrimaryCompany = getUserPrimaryCompany(account);
        const redirectTarget = hasSelectedCompany(account)
          ? "/"
          : "/onboarding/select-company";
        const r = NextResponse.redirect(new URL(redirectTarget, publicBase));
        r.cookies.set(
          "aag_session",
          signSession(
            account.id,
            normalizeRole(account.role),
            msPrimaryCompany || null,
          ),
          {
            httpOnly: true,
            secure: isHttpsRequest(req),
            sameSite: "lax",
            maxAge: 604800,
            path: "/",
          },
        );
        return r;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดในการเข้าสู่ระบบด้วย Microsoft 365";
        return NextResponse.redirect(
          new URL("/?error=" + encodeURIComponent(msg), publicBase),
        );
      }
    }
    if (["auth/login", "auth/register"].includes(route) && method === "POST") {
      const b = await req.json();
      const rawIdentifier = String(
        b.identifier ?? b.username ?? b.email ?? "",
      )
        .trim()
        .toLowerCase();
      const email = String(b.email || "")
        .trim()
        .toLowerCase();
      const password = String(b.password || "");
      const isEmailFormat = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawIdentifier);

      if (route === "auth/register") {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length > 128)
          return json({ error: "กรุณาตรวจสอบอีเมลและรหัสผ่าน" }, 400);
        if (!(await throttle(email)))
          return json({ error: "ลองหลายครั้งเกินไป กรุณารอ 15 นาที" }, 429);
      } else {
        if (
          !rawIdentifier ||
          /\s/.test(rawIdentifier) ||
          rawIdentifier.length > 150 ||
          password.length > 128
        ) {
          return json(
            { error: "กรุณาตรวจสอบ User ID / อีเมล และรหัสผ่าน" },
            400,
          );
        }
        if (!(await throttle(rawIdentifier)))
          return json({ error: "ลองหลายครั้งเกินไป กรุณารอ 15 นาที" }, 429);
      }

      let account: User | null | undefined;
      if (route === "auth/register") {
        const allowedDomains = ["age.co.th", "abm.co.th", "aag.ac.th", "aag.demo"];
        const emailDomain = email.split("@")[1];
        if (!allowedDomains.includes(emailDomain)) {
          return json(
            {
              error:
                "ระบบเปิดรับเฉพาะอีเมลองค์กรเครือ AGE Group เท่านั้น (@age.co.th, @abm.co.th, @aag.ac.th)",
            },
            403,
          );
        }
        if (password.length < 10 || !String(b.name || "").trim())
          return json(
            { error: "กรอกชื่อ และรหัสผ่านอย่างน้อย 10 ตัวอักษร" },
            400,
          );
        let assignedCompany: Company = "AGE";
        if (emailDomain.includes("abm")) assignedCompany = "ABM";
        else if (emailDomain.includes("aag")) assignedCompany = "AAG+";
        account = {
          id: randomUUID(),
          name: String(b.name).trim().slice(0, 100),
          email,
          password: await hashPasswordBcrypt(password),
          isPasswordSet: true,
          role: "employee",
          company: assignedCompany,
          allowedCompanies: [assignedCompany],
        };
        try {
          await addUser(account);
        } catch (e) {
          if (
            e instanceof Error &&
            (("code" in e && e.code === 11000) ||
              e.message === "Duplicate" ||
              e.message === "DuplicateEmail")
          )
            return json({ error: "อีเมลนี้มีบัญชีแล้ว" }, 409);
          throw e;
        }
      } else {
        const envAdminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
        const envAdminPass = process.env.ADMIN_PASSWORD;
        const isEnvAdminLogin = Boolean(
          envAdminEmail &&
            envAdminPass &&
            rawIdentifier === envAdminEmail &&
            password === envAdminPass,
        );

        // ค้นหาผู้ใช้ทั้งจาก username และ email (รวม userPrincipalName ของ Azure) แบบ case-insensitive
        account = await findUserForLogin(rawIdentifier);

        if (!isEnvAdminLogin && account && account.isActive === false) {
          return json(
            {
              error:
                "บัญชีผู้ใช้งานนี้ถูกปิดการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ",
            },
            403,
          );
        }

        // หากไม่พบบัญชีและกรอกมาเป็น User ID (ไม่ใช่อีเมล) ให้แจ้งว่ารหัส/ชื่อผู้ใช้ไม่ถูกต้องทันที
        if (!isEnvAdminLogin && !account && !isEmailFormat) {
          return json(
            { error: "User ID / อีเมล หรือรหัสผ่านไม่ถูกต้อง" },
            401,
          );
        }

        // FLOW 1: First-time Login หรือยังไม่มีรหัสผ่านในระบบ (รองรับบัญชีที่มีอยู่แล้วรวมถึง Azure ทุกโดเมน)
        const accountHasPassword = Boolean(
          account &&
            hasConfiguredPassword(
              account as User & { passwordHash?: string | null },
            ),
        );
        if (!isEnvAdminLogin && (!account || !accountHasPassword)) {
          if (!account) {
            const allowedDomains = [
              "age.co.th",
              "abm.co.th",
              "aag.ac.th",
              "aag.demo",
            ];
            const emailDomain = rawIdentifier.split("@")[1];
            if (!allowedDomains.includes(emailDomain)) {
              return json(
                {
                  error:
                    "ระบบเปิดรับเฉพาะอีเมลองค์กรเครือ AGE Group เท่านั้น (@age.co.th, @abm.co.th, @aag.ac.th)",
                },
                403,
              );
            }

            account = {
              id: randomUUID(),
              name: rawIdentifier.split("@")[0],
              email: rawIdentifier,
              password: null,
              isPasswordSet: false,
              role: "employee",
              company: undefined, // ยังไม่เลือกบริษัท ให้ไป Onboarding
            };
            try {
              await addUser(account);
            } catch (e) {
              if (
                !(
                  e instanceof Error &&
                  (("code" in e && e.code === 11000) ||
                    e.message === "Duplicate" ||
                    e.message === "DuplicateEmail")
                )
              ) {
                throw e;
              }
            }
          }

          const targetEmailForSetup = (
            account.email ||
            account.userPrincipalName ||
            (isEmailFormat ? rawIdentifier : "")
          )
            .trim()
            .toLowerCase();

          if (!targetEmailForSetup) {
            return json(
              {
                error:
                  "บัญชีนี้ยังไม่ได้ตั้งรหัสผ่านและไม่มีอีเมล กรุณาติดต่อผู้ดูแลระบบเพื่อตั้งรหัสผ่านให้",
              },
              400,
            );
          }

          // สร้าง Reset Token และส่งอีเมลตั้งรหัสผ่านครั้งแรกผ่าน Mailer ชุดกลาง
          const resetData = await createPasswordResetToken(targetEmailForSetup);
          if (resetData) {
            const recipientEmail = (
              resetData.user.email ||
              resetData.user.userPrincipalName ||
              targetEmailForSetup
            )
              .trim()
              .toLowerCase();
            const publicBase = resolveAppBaseUrl(req);
            const setupUrl = `${publicBase}/reset-password/${encodeURIComponent(resetData.token)}?mode=setup`;
            console.log(
              `[AuthLogin][FirstTime] บัญชี userId="${resetData.user.id}" email="${recipientEmail}" ยังไม่มีรหัสผ่าน -> ส่งลิงก์ตั้งรหัสผ่าน`,
            );
            await sendProjectEmail({
              to: recipientEmail,
              subject:
                "[AGE Group Learning] ยินดีต้อนรับ - กรุณากำหนดรหัสผ่านสำหรับการใช้งานครั้งแรก",
              text: `สวัสดีคุณ ${resetData.user.name || recipientEmail}\n\nกรุณาคลิกลิงก์เพื่อตั้งรหัสผ่านเข้าใช้งานครั้งแรก (หมดอายุใน 60 นาที):\n${setupUrl}`,
              html: buildPasswordLinkEmailHtml({
                userName: resetData.user.name || recipientEmail,
                actionUrl: setupUrl,
                mode: "setup",
                expiresMinutes: 60,
              }),
              tag: "Login First-Time Setup",
              debugLink: setupUrl,
            });
            await recordUserLastEmailSent(resetData.user.id);
          }

          return json({
            ok: true,
            isFirstTime: true,
            message:
              "ระบบได้ส่งลิงก์สำหรับกำหนดรหัสผ่านไปยังอีเมลของคุณเรียบร้อยแล้ว กรุณาตรวจสอบกล่องข้อความ",
          });
        }

        if (isEnvAdminLogin) {
          if (!account) {
            account = {
              id: "admin-initial",
              name: "ผู้ดูแลระบบ AAG+",
              email: rawIdentifier,
              password: hashPassword(password),
              role: "admin",
            };
          } else {
            account = {
              ...account,
              role: "admin",
            };
          }
        } else if (
          !account ||
          !account.password ||
          !verifyPassword(password, account.password)
        ) {
          return json(
            { error: "User ID / อีเมล หรือรหัสผ่านไม่ถูกต้อง" },
            401,
          );
        }
      }
      await recordUserLastLogin(account.id);
      const accountPrimaryCompany = getUserPrimaryCompany(account);
      const token = signSession(
        account.id,
        normalizeRole(account.role),
        accountPrimaryCompany || null,
      );
      const r = json({
        user: safeUser(account),
        token,
        needsOnboarding: !hasSelectedCompany(account),
      });
      r.cookies.set("aag_session", token, {
        httpOnly: true,
        secure: isHttpsRequest(req),
        sameSite: "lax",
        maxAge: 604800,
        expires: new Date(Date.now() + 7 * 86400000),
        path: "/",
      });
      return r;
    }
    if (!user) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
    if (user.isActive === false) {
      return json(
        {
          error:
            "บัญชีผู้ใช้งานนี้ถูกปิดการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ",
        },
        403,
      );
    }
    if (route === "courses" && method === "GET") {
      const companyQuery = normalizeCompanyCode(
        req.nextUrl.searchParams.get("company"),
      );
      const companyToVerify =
        companyQuery ||
        normalizeCompanyCode(sessionPayload?.company || "") ||
        normalizeCompanyCode(user.companyId || user.company || "");
      if (
        companyToVerify &&
        companyToVerify !== "ALL" &&
        !(await companyExistsInSystem(companyToVerify))
      ) {
        const liveCompanyIds = await loadLiveCompanyIds();
        const remainingUserCompanies = Array.isArray(user.allowedCompanies)
          ? user.allowedCompanies
              .map((c) => normalizeCompanyCode(c))
              .filter((c) => Boolean(c) && liveCompanyIds.has(c))
          : [];
        const hasOtherCompanies = isAdminRole(user.role)
          ? liveCompanyIds.size > 0
          : Array.isArray(user.allowedCompanies)
            ? remainingUserCompanies.length > 0
            : liveCompanyIds.size > 0;
        return json(
          {
            ok: false,
            code: "COMPANY_DELETED",
            deletedCompany: companyToVerify,
            error: "ไม่พบพื้นที่การเรียนรู้นี้ — บริษัทนี้ถูกลบออกจากระบบแล้ว",
            hasOtherCompanies,
            availableCompaniesCount: liveCompanyIds.size,
            remainingCompanies: remainingUserCompanies,
          },
          404,
        );
      }
      const all = await allCourses();
      const visible = filterVisibleCoursesForUser(all, user, companyQuery);
      return json({ courses: visible.map(publicCourse) });
    }
    if (route === "courses" && ["POST", "PUT"].includes(method)) {
      if (!hasPermission(user, "manage_courses"))
        return json({ error: "ไม่มีสิทธิ์ในการสร้างหลักสูตร" }, 403);
      const b = await req.json();
      let data;
      try {
        data = validateCourse(b);
      } catch (e) {
        return json(
          { error: e instanceof Error ? e.message : "ข้อมูลไม่ถูกต้อง" },
          400,
        );
      }

      const isSuperAdmin = isAdminRole(user.role);
      const userComp = normalizeCompanyCode(
        user.companyId || user.company || "AGE",
      );
      const requestedComp = normalizeCompanyCode(
        b.company || b.companyCode || b.companyId || "",
      );

      // Manager MUST create courses belonging strictly to their own company; Admin uses requested company directly
      if (!isSuperAdmin) {
        data.company = userComp as Company;
        data.companyId = userComp;
        data.companyCode = userComp;
      } else {
        const resolvedComp = requestedComp || normalizeCompanyCode(data.company || data.companyId || userComp);
        data.company = resolvedComp as Company;
        data.companyId = resolvedComp;
        data.companyCode = resolvedComp;
      }

      const id = method === "POST" ? randomUUID() : String(b.id || "");
      let existingCourse: Course | undefined;
      if (method === "PUT") {
        existingCourse = await courseById(id);
        if (!existingCourse) return json({ error: "ไม่พบคอร์ส" }, 404);
        const existingComp = normalizeCompanyCode(
          existingCourse.company ||
            existingCourse.companyId ||
            resolveCourseCompany(existingCourse),
        );
        if (!isSuperAdmin && userComp !== existingComp) {
          return json(
            { error: "คุณไม่มีสิทธิ์แก้ไขหลักสูตรของบริษัทอื่น" },
            403,
          );
        }
        data.createdAt =
          existingCourse.createdAt || data.createdAt || new Date().toISOString();
        data.updatedAt = new Date().toISOString();
      } else {
        data.createdAt = data.createdAt || new Date().toISOString();
        data.updatedAt = new Date().toISOString();
      }
      const targetLessonId = resolveUpdatedLessonId(existingCourse, data, b);
      await mutateCourse(id, data);
      await notifyCourseAudience({
        courseId: id,
        courseTitle: data.title,
        company: String(data.company || data.companyCode || "AGE"),
        actorUserId: user.id,
        isNewCourse: method === "POST",
        lessonId: targetLessonId,
      });
      return json({ ok: true, id, company: data.company, companyId: data.companyId });
    }
    if (route === "progress" && method === "GET")
      return json({ progress: await getProgress(user.id) });
    if (route === "notifications/read" && method === "GET") {
      return json({
        ok: true,
        readIds: Array.isArray((user as any).readNotificationIds)
          ? (user as any).readNotificationIds
          : [],
      });
    }
    if (
      route === "notifications/read" &&
      (method === "PATCH" || method === "POST")
    ) {
      const b = await req.json().catch(() => ({}));
      const ids = Array.isArray(b?.ids)
        ? b.ids.map(String).filter(Boolean)
        : typeof b?.id === "string" && b.id
          ? [b.id]
          : [];
      if (ids.length > 0) {
        if (demo) {
          const { memory } = await import("../../../lib/store.ts");
          const store = memory();
          const target = store.users.find((u: User) => u.id === user.id) as any;
          if (target) {
            const current = Array.isArray(target.readNotificationIds)
              ? target.readNotificationIds
              : [];
            target.readNotificationIds = Array.from(
              new Set([...current, ...ids]),
            );
          }
        } else {
          try {
            const db = await database();
            await db.collection("users").updateOne(
              { id: user.id },
              {
                $addToSet: { readNotificationIds: { $each: ids } },
                $set: { updatedAt: new Date() },
              },
            );
          } catch {}
        }
      }
      return json({ ok: true, readIds: ids });
    }
    if (route === "progress" && method === "POST") {
      const b = await req.json();
      if (
        !b ||
        typeof b.courseId !== "string" ||
        typeof b.lessonId !== "string"
      )
        return json({ error: "ข้อมูลบทเรียนไม่ถูกต้อง" }, 400);
      const c = await courseById(b.courseId);
      const lesson = c?.lessons.find((l) => l.id === b.lessonId);
      if (!c || !lesson) return json({ error: "ไม่พบบทเรียน" }, 400);
      const roleMatch = isCourseTargetMatch(c.targetRole, user.role);
      const assignedMatch =
        !user.assignedCourses ||
        user.assignedCourses.includes("all") ||
        user.assignedCourses.includes(c.id);
      const courseCompany = resolveCourseCompany(c);
      const companyMatch = isCompanyAllowedForUser(user, courseCompany);

      if (!canManageCourses(user.role) && (!roleMatch || !assignedMatch || !companyMatch))
        return json({ error: "ไม่มีสิทธิ์เข้าถึงคอร์สนี้" }, 403);
      if ("completedPages" in b || "lastPage" in b) {
        const isPdfLesson =
          lesson.type === "pdf" || (!lesson.videoUrl && Boolean(lesson.pdfUrl));
        if (!isPdfLesson && !lesson.pdfUrl) {
          return json({ error: "บทเรียนนี้ไม่มีเอกสาร PDF ที่ติดตามได้" }, 400);
        }
        const totalPages = Number(b.totalPages);
        const lastPage = Number(b.lastPage ?? 1);
        const completedPages = Array.isArray(b.completedPages)
          ? b.completedPages.map(Number).filter((n: number) => Number.isInteger(n))
          : [];
        if (
          !Number.isInteger(totalPages) ||
          totalPages < 1 ||
          totalPages > 2000
        ) {
          return json({ error: "จำนวนหน้าเอกสาร PDF ไม่ถูกต้อง" }, 400);
        }
        if (!Number.isFinite(lastPage) || lastPage < 1) {
          return json({ error: "เลขหน้าเอกสาร PDF ไม่ถูกต้อง" }, 400);
        }
        const pdfProgress = await savePdfProgress(
          user.id,
          c.id,
          lesson.id,
          completedPages,
          lastPage,
          totalPages,
        );
        return json({ ok: true, pdfProgress });
      }
      if ("currentTime" in b) {
        if (!lesson.videoUrl)
          return json({ error: "บทเรียนนี้ไม่มีวิดีโอที่ติดตามได้" }, 400);
        if (
          typeof b.currentTime !== "number" ||
          !Number.isFinite(b.currentTime)
        )
          return json({ error: "ตำแหน่งวิดีโอไม่ถูกต้อง" }, 400);
        const videoProgress = await saveVideoProgress(
          user.id,
          c.id,
          lesson.id,
          b.currentTime,
          lesson.videoDurationSeconds ?? lesson.minutes * 60,
        );
        return json({ ok: true, videoProgress });
      }
      const isPdfLesson =
        lesson.type === "pdf" || (!lesson.videoUrl && Boolean(lesson.pdfUrl));
      if (isPdfLesson) {
        const currentPdfProgress = (await getProgress(user.id))
          .find((item) => item.courseId === c.id)
          ?.pdfProgress?.find((item) => item.lessonId === lesson.id);
        if (
          !currentPdfProgress ||
          (!currentPdfProgress.completed &&
            currentPdfProgress.progressPercent < 100)
        ) {
          return json(
            {
              error:
                "กรุณาเปิดอ่านเอกสาร PDF ให้ครบทุกหน้า (100%) ก่อนทำเครื่องหมายว่าอ่านจบแล้ว",
            },
            400,
          );
        }
      } else if (
        lesson.videoUrl &&
        !isGoogleDriveVideoUrl(lesson.videoUrl) &&
        !(await getProgress(user.id))
          .find((item) => item.courseId === c.id)
          ?.videoProgress?.some(
            (item) => item.lessonId === lesson.id && item.completed,
          )
      )
        return json(
          { error: "กรุณาดูวิดีโอให้ถึง 100% ก่อนทำเครื่องหมายเรียนจบ" },
          400,
        );
      await saveProgress(user.id, c.id, { lessonId: b.lessonId });
      return json({ ok: true });
    }
    if (
      (route === "upload" || route === "admin/upload-pdf") &&
      method === "POST"
    ) {
      if (!hasPermission(user, "manage_courses"))
        return json(
          { error: "เฉพาะผู้ดูแลระบบหรือผู้จัดการเรียนเท่านั้น" },
          403,
        );
      const formData = await req.formData();
      const file =
        formData.get("pdf") || formData.get("file") || formData.get("document");
      if (!file || !(file instanceof File))
        return json({ error: "ไม่พบไฟล์เอกสาร PDF ที่ต้องการอัปโหลด" }, 400);
      const nameLower = file.name.toLowerCase();
      const isPdf =
        nameLower.endsWith(".pdf") &&
        (!file.type || file.type === "application/pdf");
      if (!isPdf)
        return json(
          { error: "รองรับเฉพาะไฟล์เอกสารนามสกุล .pdf เท่านั้น" },
          400,
        );
      if (file.size > 20 * 1024 * 1024)
        return json(
          { error: "ขนาดไฟล์ PDF ต้องไม่เกิน 20MB กรุณาบีบอัดไฟล์ก่อนอัปโหลด" },
          400,
        );
      const safeBase = `doc-${Date.now()}-${randomUUID().slice(0, 8)}.pdf`;
      const pdfsDir = join(process.cwd(), "public", "pdfs");
      await mkdir(pdfsDir, { recursive: true });
      const filePath = join(pdfsDir, safeBase);
      const buffer = Buffer.from(await file.arrayBuffer());
      await writeFile(filePath, buffer);
      return json({
        ok: true,
        url: `/pdfs/${safeBase}`,
        fileName: file.name,
        fileSize: file.size,
        filename: safeBase,
      });
    }
    if (route === "quiz" && method === "POST") {
      const b = await req.json();
      const c = await courseById(b.courseId);
      if (!c) return json({ error: "ไม่พบคอร์ส" }, 404);
      const quizRoleMatch = isCourseTargetMatch(c.targetRole, user.role);
      const quizAssignedMatch =
        !user.assignedCourses ||
        user.assignedCourses.includes("all") ||
        user.assignedCourses.includes(c.id);
      const quizCourseCompany = resolveCourseCompany(c);
      const quizCompanyMatch = isCompanyAllowedForUser(user, quizCourseCompany);

      if (!canManageCourses(user.role) && (!quizRoleMatch || !quizAssignedMatch || !quizCompanyMatch))
        return json({ error: "ไม่มีสิทธิ์เข้าถึงคอร์สนี้" }, 403);
      const p = (await getProgress(user.id)).find((p) => p.courseId === c.id);
      const incompletePdfLesson = c.lessons.find((l) => {
        const isPdf = l.type === "pdf" || (!l.videoUrl && Boolean(l.pdfUrl));
        if (!isPdf) return false;
        const pdfProg = p?.pdfProgress?.find((item) => item.lessonId === l.id);
        const doneViaPdf =
          Boolean(pdfProg?.completed) &&
          (pdfProg?.totalPages ?? 0) > 0 &&
          (pdfProg?.completedPages?.length ?? 0) >= (pdfProg?.totalPages ?? 0);
        const doneLegacyWithoutPdfProgress =
          Boolean(p?.completed?.includes(l.id)) && !pdfProg;
        return !doneViaPdf && !doneLegacyWithoutPdfProgress;
      });
      if (incompletePdfLesson) {
        return json(
          {
            error:
              "กรุณาเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบได้ (กรุณาอ่านเอกสาร PDF ให้ครบทุกหน้าก่อน)",
          },
          403,
        );
      }
      if (!c.lessons.every((l) => p?.completed?.includes(l.id)))
        return json(
          { error: "กรุณาเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบได้" },
          403,
        );

      const quizList =
        Array.isArray(c.quizzes) && c.quizzes.length > 0
          ? c.quizzes
          : c.quiz
            ? [c.quiz]
            : [];
      const buildIssuedCertificateSnapshot = async () => {
        const companyDefaults = await getCompanySignatoryDefaults(
          resolveCourseCompany(c),
        );
        const resolved = resolveCertificateSignatory({
          course: c,
          company: companyDefaults,
        });
        const issuedAt = new Date().toISOString();
        return {
          includeCertificateSignatory: resolved.includeSignatory,
          signatoryName: resolved.includeSignatory ? resolved.signatoryName : "",
          signatoryTitle: resolved.includeSignatory ? resolved.signatoryTitle : "",
          signatureUrl: resolved.includeSignatory ? resolved.signatureUrl : "",
          certificateSnapshot: {
            includeCertificateSignatory: resolved.includeSignatory,
            signatoryName: resolved.includeSignatory ? resolved.signatoryName : "",
            signatoryTitle: resolved.includeSignatory
              ? resolved.signatoryTitle
              : "",
            signatureUrl: resolved.includeSignatory ? resolved.signatureUrl : "",
            issuedAt,
          },
        };
      };

      const passingScore = resolveCoursePassingScore(c);
      const total = quizList.length;
      if (total === 0) {
        const snap = await buildIssuedCertificateSnapshot();
        await saveProgress(user.id, c.id, {
          passed: true,
          quizScore: 0,
          quizTotal: 0,
          ...snap,
        });
        return json({
          passed: true,
          score: 0,
          total: 0,
          percent: 100,
          passingScore,
          passThreshold: passingScore,
        });
      }

      const submittedAnswers: number[] = Array.isArray(b.answers)
        ? b.answers.map(Number)
        : typeof b.answer === "number"
          ? [b.answer]
          : [];

      let score = 0;
      for (let i = 0; i < total; i++) {
        if (submittedAnswers[i] === quizList[i].answer) {
          score++;
        }
      }

      const percent = Math.round((score / total) * 100);
      const passed = percent >= passingScore;

      const snapshotFields = passed ? await buildIssuedCertificateSnapshot() : {};
      await saveProgress(user.id, c.id, {
        ...(passed ? { passed: true, ...snapshotFields } : {}),
        quizScore: score,
        quizTotal: total,
      });

      return json({
        passed,
        score,
        total,
        percent,
        passingScore,
        passThreshold: passingScore,
      });
    }
    if (route.startsWith("admin/")) {
      const isCourseAdminRoute =
        route === "admin/courses" ||
        route === "admin/upload" ||
        route === "admin/upload-image" ||
        path[1] === "courses";
      if (isCourseAdminRoute) {
        if (!hasPermission(user, "manage_courses") && !hasPermission(user, "manage_users")) {
          return json(
            {
              error:
                route === "admin/courses"
                  ? "ไม่มีสิทธิ์ในการสร้างหลักสูตร"
                  : "เฉพาะผู้ดูแลระบบหรือผู้จัดการเรียนเท่านั้น",
            },
            403,
          );
        }
      } else if (!hasAnyAdminPermission(user)) {
        return json(
          {
            error: "เฉพาะผู้ดูแลระบบหรือผู้จัดการเรียนเท่านั้น",
          },
          403,
        );
      }
      if (route === "admin/upload" && method === "POST") {
        const formData = await req.formData();
        const file = formData.get("video");
        if (!file || !(file instanceof File))
          return json({ error: "ไม่พบไฟล์วิดีโอ" }, 400);
        const nameLower = file.name.toLowerCase();
        const ext = nameLower.endsWith(".mp4")
          ? "mp4"
          : nameLower.endsWith(".webm")
            ? "webm"
            : nameLower.endsWith(".mov")
              ? "mov"
              : "";
        if (!ext)
          return json({ error: "รองรับเฉพาะไฟล์ MP4, WebM หรือ MOV เท่านั้น" }, 400);
        const safeBase = `upload-${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
        const videosDir = join(process.cwd(), "public", "videos");
        await mkdir(videosDir, { recursive: true });
        const filePath = join(videosDir, safeBase);
        await pipeline(
          Readable.fromWeb(file.stream() as unknown as WebReadableStream),
          createWriteStream(filePath),
        );
        return json({ ok: true, url: `/videos/${safeBase}`, filename: safeBase });
      }
      if (route === "admin/upload-image" && method === "POST") {
        const formData = await req.formData();
        const file = formData.get("image") || formData.get("file");
        if (!file || !(file instanceof File))
          return json({ error: "ไม่พบไฟล์รูปภาพหรือวิดีโอ" }, 400);
        const nameLower = file.name.toLowerCase();
        let ext = "";
        let isVideo = false;
        if (nameLower.endsWith(".jpg") || nameLower.endsWith(".jpeg")) ext = "jpg";
        else if (nameLower.endsWith(".png")) ext = "png";
        else if (nameLower.endsWith(".webp")) ext = "webp";
        else if (nameLower.endsWith(".mp4")) { ext = "mp4"; isVideo = true; }
        else if (nameLower.endsWith(".webm")) { ext = "webm"; isVideo = true; }
        else if (nameLower.endsWith(".mov")) { ext = "mov"; isVideo = true; }
        if (!ext)
          return json(
            {
              error:
                "รองรับเฉพาะไฟล์รูปภาพ (.jpg, .jpeg, .png, .webp) หรือวิดีโอ (.mp4, .webm, .mov) เท่านั้น",
            },
            400,
          );
        if (!isVideo && file.size > 15 * 1024 * 1024)
          return json(
            { error: "ไฟล์รูปภาพหน้าปกต้องมีขนาดไม่เกิน 15MB" },
            400,
          );
        const safeBase = `cover-${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
        const targetDir = isVideo
          ? join(process.cwd(), "public", "videos")
          : join(process.cwd(), "public", "images", "courses");
        await mkdir(targetDir, { recursive: true });
        const filePath = join(targetDir, safeBase);
        if (isVideo) {
          await pipeline(
            Readable.fromWeb(file.stream() as unknown as WebReadableStream),
            createWriteStream(filePath),
          );
          return json({ ok: true, url: `/api/videos/${safeBase}`, filename: safeBase, isVideo: true });
        }
        const buffer = Buffer.from(await file.arrayBuffer());
        await writeFile(filePath, buffer);
        return json({ ok: true, url: `/images/courses/${safeBase}`, filename: safeBase, isVideo: false });
      }
      if (route === "user/select-company" && method === "POST") {
        const b = await req.json();
        const selectedCompany = normalizeCompanyCode(b.company || b.companyCode || b.companyId);
        if (!selectedCompany) {
          return json({ error: "กรุณาเลือกบริษัทที่ถูกต้อง" }, 400);
        }
        if (demo) {
          const { memory } = await import("../../../lib/store.ts");
          const store = memory();
          const target = store.users.find((u: User) => u.id === user.id);
          if (target) {
            target.company = selectedCompany;
            target.allowedCompanies = [selectedCompany];
          }
        } else {
          const db = await database();
          await db.collection("users").updateOne(
            { id: user.id },
            { $set: { company: selectedCompany, allowedCompanies: [selectedCompany], updatedAt: new Date() } },
          );
        }
        return json({ ok: true, company: selectedCompany });
      }

      if ((route === "admin/report" || route === "admin/users") && method === "GET") {
        const allUsers = await report();
        const sanitizeReportUser = (item: (typeof allUsers)[number]) => {
          const {
            password: _password,
            passwordHash: _passwordHash,
            ...safe
          } = item as (typeof allUsers)[number] & {
            password?: unknown;
            passwordHash?: unknown;
          };
          const hasLearningHistory = Boolean(safe.hasLearningHistory);
          const lastLoginAt = safe.lastLoginAt ?? null;
          const eligibility = evaluateUserDeletionEligibility({
            targetUser: { id: safe.id, lastLoginAt },
            currentAdminId: user.id,
            hasLearningHistory,
          });
          return {
            ...safe,
            hasPassword: Boolean(safe.hasPassword),
            hasLearningHistory,
            lastLoginAt,
            canDelete: eligibility.canDelete,
            ...(eligibility.deleteBlockReason
              ? { deleteBlockReason: eligibility.deleteBlockReason }
              : {}),
          };
        };
        const resultUsers =
          user.role === "manager" && (user.companyId || user.company)
            ? allUsers.filter(
                (u) =>
                  (u.companyId || u.company) ===
                  (user.companyId || user.company),
              )
            : allUsers;
        // สั่งดึงรูปจาก Microsoft แบบเบื้องหลัง (Non-blocking) ให้คนที่ยังไม่เคยเช็กหรือเกิน 24 ชม.
        triggerBackgroundMicrosoftAvatarSync(resultUsers);
        return json({ users: resultUsers.map(sanitizeReportUser) });
      }
      if (route === "admin/users" && method === "POST") {
        if (!isAdminRole(user.role))
          return json({ error: "เฉพาะผู้ดูแลระบบเท่านั้น" }, 403);
        const b = await req.json();
        const hasUsernameField = "username" in b;
        const username = String(b.username || "")
          .trim()
          .toLowerCase();
        const email = String(b.email || "")
          .trim()
          .toLowerCase();
        const password = String(b.password || "");
        const name = String(b.name || "").trim();
        const role: Role = normalizeRole(String(b.role || "employee"));

        if (!name) {
          return json({ error: "กรุณาระบุชื่อ-นามสกุลผู้ใช้งาน" }, 400);
        }

        // บังคับระบุ User ID เมื่อส่งฟิลด์ username หรือเมื่อไม่ได้กรอกอีเมล
        if (hasUsernameField || !email) {
          if (!username) {
            return json(
              { error: "กรุณาระบุ User ID / ชื่อผู้ใช้สำหรับเข้าสู่ระบบ" },
              400,
            );
          }
          if (/\s/.test(username)) {
            return json(
              { error: "User ID ต้องไม่มีช่องว่าง (เช่น emp001 หรือ somchai.j)" },
              400,
            );
          }
          if (username.length < 2 || username.length > 60) {
            return json(
              { error: "User ID ต้องมีความยาวระหว่าง 2–60 ตัวอักษร" },
              400,
            );
          }
        }

        // อีเมลเป็น Optional — ตรวจสอบรูปแบบเฉพาะเมื่อกรอกมาเท่านั้น
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return json({ error: "รูปแบบอีเมลไม่ถูกต้อง" }, 400);
        }

        if (password.length < 10) {
          return json(
            { error: "รหัสผ่านต้องมีอย่างน้อย 10 ตัวอักษร" },
            400,
          );
        }

        // ตรวจสอบซ้ำล่วงหน้าทั้ง username และ email
        if (username) {
          const dupUser = await findUserForLogin(username);
          if (dupUser) {
            return json(
              {
                error: `User ID "${username}" ถูกใช้งานในระบบแล้ว กรุณาใช้ชื่อผู้ใช้อื่น`,
              },
              409,
            );
          }
        }
        if (email) {
          const dupEmail = await userBy("email", email);
          if (dupEmail) {
            return json({ error: "อีเมลนี้มีบัญชีในระบบแล้ว" }, 409);
          }
        }

        const assignedCourses = Array.isArray(b.assignedCourses)
          ? b.assignedCourses.map(String)
          : undefined;
        const hashedPassword = await hashPasswordBcrypt(password);
        const now = new Date();
        const newUser: User = {
          id: randomUUID(),
          ...(username ? { username } : {}),
          name: name.slice(0, 100),
          ...(email ? { email } : {}),
          password: hashedPassword,
          isPasswordSet: true,
          isActive: true,
          role,
          createdAt: now,
          updatedAt: now,
          ...(assignedCourses ? { assignedCourses } : {}),
        };
        try {
          await addUser(newUser);
        } catch (e) {
          if (e instanceof Error) {
            const keyPattern = (e as Error & { keyPattern?: Record<string, unknown> }).keyPattern;
            if (
              e.message === "DuplicateUsername" ||
              (keyPattern && "username" in keyPattern)
            ) {
              return json(
                {
                  error: `User ID "${username}" ถูกใช้งานในระบบแล้ว กรุณาใช้ชื่อผู้ใช้อื่น`,
                },
                409,
              );
            }
            if (
              e.message === "DuplicateEmail" ||
              e.message === "Duplicate" ||
              ("code" in e && e.code === 11000)
            ) {
              return json({ error: "อีเมลหรือชื่อผู้ใช้นี้มีบัญชีในระบบแล้ว" }, 409);
            }
          }
          throw e;
        }
        return json({ ok: true, user: safeUser(newUser) });
      }
      if (route === "admin/users" && method === "PUT") {
        const b = await req.json();
        const targetUserId = String(b.userId || "");
        if (!targetUserId)
          return json({ error: "ไม่พบรหัสผู้ใช้" }, 400);
        if ("role" in b) {
          if (
            !isAdminRole(user.role) &&
            !hasPermission(user, "manage_permissions")
          )
            return json({ error: "เฉพาะผู้ดูแลระบบเท่านั้นที่เปลี่ยนบทบาทได้" }, 403);
          const targetRole: Role = normalizeRole(String(b.role || "employee"));
          await updateUserRole(targetUserId, targetRole);
          await createNotification({
            userId: targetUserId,
            title: "อัปเดตสิทธิ์การใช้งาน",
            message: `ผู้ดูแลระบบได้ปรับบทบาทของคุณเป็น ${getRoleLabel(targetRole)}`,
            type: "permission",
            link: "/",
          });
        }
        if ("assignedCourses" in b && Array.isArray(b.assignedCourses)) {
          await updateUserCourses(targetUserId, b.assignedCourses.map(String));
          await createNotification({
            userId: targetUserId,
            title: "อัปเดตสิทธิ์เข้าเรียนคอร์ส",
            message: "ผู้ดูแลระบบได้อัปเดตสิทธิ์การเข้าเรียนคอร์สของคุณ",
            type: "permission",
            link: "/?view=catalog",
          });
        }
        return json({ ok: true });
      }
      if (path[1] === "users" && path[2] && method === "DELETE") {
        if (!isAdminRole(user.role))
          return json({ error: "เฉพาะผู้ดูแลระบบเท่านั้น" }, 403);
        const targetUserId = decodeURIComponent(path[2]);
        if (targetUserId === user.id)
          return json({ error: "ไม่สามารถลบบัญชีของตนเองได้" }, 400);
        await deleteUser(targetUserId);
        return json({ ok: true });
      }
      if (route === "admin/courses" && method === "GET") {
        const companyQuery = normalizeCompanyCode(
          req.nextUrl.searchParams.get("company"),
        );
        if (
          companyQuery &&
          companyQuery !== "ALL" &&
          !(await companyExistsInSystem(companyQuery))
        ) {
          const liveCompanyIds = await loadLiveCompanyIds();
          return json(
            {
              ok: false,
              code: "COMPANY_DELETED",
              deletedCompany: companyQuery,
              error: "ไม่พบพื้นที่การเรียนรู้นี้ — บริษัทนี้ถูกลบออกจากระบบแล้ว",
              hasOtherCompanies: liveCompanyIds.size > 0,
              availableCompaniesCount: liveCompanyIds.size,
            },
            404,
          );
        }
        const targetCompany = companyQuery
          ? (companyQuery as Company)
          : undefined;

        const all = await allCourses(
          targetCompany ? { company: targetCompany } : undefined,
        );
        if (targetCompany) {
          return json({
            courses: all.filter(
              (c) => normalizeCompanyCode(resolveCourseCompany(c)) === targetCompany,
            ),
          });
        }
        return json({ courses: all });
      }
      if (route === "admin/courses" && ["POST", "PUT"].includes(method)) {
        if (!hasPermission(user, "manage_courses")) {
          return json({ error: "ไม่มีสิทธิ์ในการสร้างหรือแก้ไขหลักสูตร" }, 403);
        }
        const b = await req.json();
        let data;
        try {
          data = validateCourse(b);
        } catch (e) {
          return json(
            { error: e instanceof Error ? e.message : "ข้อมูลไม่ถูกต้อง" },
            400,
          );
        }

        const isSuperAdmin = isAdminRole(user.role);
        const userComp = normalizeCompanyCode(
          user.companyId || user.company || "AGE",
        );
        const requestedComp = normalizeCompanyCode(
          b.company || b.companyCode || b.companyId || "",
        );

        if (!isSuperAdmin) {
          data.company = userComp as Company;
          data.companyId = userComp;
          data.companyCode = userComp;
        } else {
          const resolvedComp =
            requestedComp ||
            normalizeCompanyCode(data.company || data.companyId || userComp);
          data.company = resolvedComp as Company;
          data.companyId = resolvedComp;
          data.companyCode = resolvedComp;
        }

        const id = method === "POST" ? randomUUID() : String(b.id || "");
        let existingCourse: Course | undefined;
        if (method === "PUT") {
          existingCourse = await courseById(id);
          if (!existingCourse) return json({ error: "ไม่พบคอร์ส" }, 404);
          const existingComp = normalizeCompanyCode(
            existingCourse.company ||
              existingCourse.companyId ||
              resolveCourseCompany(existingCourse),
          );
          if (!isSuperAdmin && userComp && userComp !== existingComp) {
            return json(
              { error: "คุณไม่มีสิทธิ์แก้ไขหลักสูตรของบริษัทอื่น" },
              403,
            );
          }
          data.createdAt =
            existingCourse.createdAt || data.createdAt || new Date().toISOString();
          data.updatedAt = new Date().toISOString();
        } else {
          data.createdAt = data.createdAt || new Date().toISOString();
          data.updatedAt = new Date().toISOString();
        }
        const targetLessonId = resolveUpdatedLessonId(existingCourse, data, b);
        await mutateCourse(id, data);
        await notifyCourseAudience({
          courseId: id,
          courseTitle: data.title,
          company: String(data.company || data.companyCode || "AGE"),
          actorUserId: user.id,
          isNewCourse: method === "POST",
          lessonId: targetLessonId,
        });
        return json({ ok: true, id, company: data.company, companyId: data.companyId });
      }
      if (path[1] === "courses" && path[2] && method === "DELETE") {
        if (!hasPermission(user, "manage_courses")) {
          return json({ error: "ไม่มีสิทธิ์ในการลบหลักสูตร" }, 403);
        }
        const existing = await courseById(path[2]);
        if (!existing) return json({ error: "ไม่พบคอร์ส" }, 404);
        const userComp = normalizeCompanyCode(user.companyId || user.company || "");
        const existingComp = normalizeCompanyCode(resolveCourseCompany(existing));
        if (!isAdminRole(user.role) && userComp && userComp !== existingComp) {
          return json(
            { error: "คุณไม่มีสิทธิ์ลบหลักสูตรของบริษัทอื่น" },
            403,
          );
        }
        await mutateCourse(path[2], null, true);
        return json({ ok: true });
      }
    }
    return json({ error: "ไม่พบ API" }, 404);
  } catch (e) {
    const switchedToFallback = activateDemoFallback(e);
    const errMessage = e instanceof Error ? e.message : String(e);
    const errName = e instanceof Error ? e.name : "UnknownError";

    console.error("[ERROR] AAG API Server / Database Error:", {
      route: requestedRoute,
      method: req.method,
      name: errName,
      message: errMessage,
      code: (e as any)?.code,
      cause: (e as any)?.cause?.message || (e as any)?.cause,
    });

    if (requestedRoute === "auth/session" && switchedToFallback)
      return json({
        user: null,
        demo: true,
        fallback: true,
        dbError: `[${errName}] ${errMessage}`,
      });

    let hint = "";
    if (
      errMessage.includes("alert number 80") ||
      errMessage.includes("SSL") ||
      errMessage.includes("TLS") ||
      errName === "MongoServerSelectionError"
    ) {
      hint = " (ตรวจสอบ MongoDB Atlas: IP ของเครื่องคุณอาจยังไม่ได้ถูก Whitelist ใน Network Access)";
    } else if (
      errMessage.includes("bad auth") ||
      errMessage.includes("AuthenticationFailed") ||
      (e as any)?.code === 8000
    ) {
      hint = " (ตรวจสอบ MONGODB_URI: ชื่อผู้ใช้หรือรหัสผ่านฐานข้อมูลไม่ถูกต้อง)";
    } else if (errMessage.includes("MONGODB_URI is required")) {
      hint = " (ตรวจสอบ .env.local: ไม่พบค่า MONGODB_URI)";
    }

    const directErrorMsg = `[${errName}] ${errMessage}`;

    return json(
      {
        error: switchedToFallback
          ? `เชื่อมต่อฐานข้อมูลไม่ได้ชั่วคราว (${directErrorMsg}${hint}) ระบบเปิดใช้ข้อมูลสาธิตในหน่วยความจำแล้ว`
          : `ระบบไม่พร้อมใช้งาน: ${directErrorMsg}${hint}`,
        errorDetails: errMessage,
        errorName: errName,
      },
      503,
    );
  }
}
export {
  handle as GET,
  handle as POST,
  handle as PUT,
  handle as PATCH,
  handle as DELETE,
};
