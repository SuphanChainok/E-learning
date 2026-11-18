import {
  type User,
  type Role,
  type Company,
  normalizeRole,
  normalizeCompanyCode,
  canManageCourses,
  isAdminRole,
  resolveCourseCompany,
} from "../../../lib/types.ts";
import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  allCourses,
  courseById,
  userBy,
  addUser,
  syncMicrosoftLoginUser,
  getProgress,
  saveProgress,
  saveVideoProgress,
  mutateCourse,
  updateUserRole,
  updateUserCourses,
  deleteUser,
  report,
  throttle,
  demo,
  fallbackMode,
  database,
  activateDemoFallback,
  dbLastError,
  createPasswordResetToken,
} from "../../../lib/store.ts";
import nodemailer from "nodemailer";
import { publicCourse } from "../../../lib/data.ts";
import {
  hashPassword,
  verifyPassword,
  signSession,
  readSession,
  signOAuthState,
  readOAuthState,
  validateCourse,
} from "../../../lib/security.ts";
import {
  getMicrosoftAuthorizeUrl,
  exchangeMicrosoftCodeForProfile,
} from "../../../lib/microsoftGraph.ts";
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
        route === "admin/upload" || route === "admin/upload-image";
      const maxLimit = isUpload ? 100 * 1024 * 1024 : 1000000;
      if (Number(req.headers.get("content-length") || 0) > maxLimit)
        return json({ error: "ข้อมูลใหญ่เกินไป" }, 413);
    }
    const uid = readSession(req.cookies.get("aag_session")?.value || "");
    const safeUser = (u: User) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: normalizeRole(u.role),
      company: u.company,
      allowedCompanies: u.allowedCompanies,
      assignedCourses: u.assignedCourses,
    });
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
      const user = await userBy("id", uid);
      return json({
        user: user ? safeUser(user) : null,
        demo,
        fallback: fallbackMode,
        dbError: dbLastError || null,
      });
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
        const profile = await exchangeMicrosoftCodeForProfile(
          code,
          stateData.redirectUri,
        );
        const account = await syncMicrosoftLoginUser(profile);
        const r = NextResponse.redirect(new URL("/", publicBase));
        r.cookies.set(
          "aag_session",
          signSession(account.id, normalizeRole(account.role)),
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
      const email = String(b.email || "")
        .trim()
        .toLowerCase();
      const password = String(b.password || "");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length > 128)
        return json({ error: "กรุณาตรวจสอบอีเมลและรหัสผ่าน" }, 400);
      if (!(await throttle(email)))
        return json({ error: "ลองหลายครั้งเกินไป กรุณารอ 15 นาที" }, 429);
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
          password: hashPassword(password),
          role: "employee",
          company: assignedCompany,
          allowedCompanies: [assignedCompany],
        };
        try {
          await addUser(account);
        } catch (e) {
          if (
            e instanceof Error &&
            (("code" in e && e.code === 11000) || e.message === "Duplicate")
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
            email === envAdminEmail &&
            password === envAdminPass,
        );

        account = await userBy("email", email);

        // FLOW 1: First-time Login หรือยังไม่มีรหัสผ่านในระบบ
        if (!isEnvAdminLogin && (!account || !account.password)) {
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

          if (!account) {
            account = {
              id: randomUUID(),
              name: email.split("@")[0],
              email,
              password: "",
              role: "employee",
              company: undefined, // ยังไม่เลือกบริษัท ให้ไป Onboarding
            };
            try {
              await addUser(account);
            } catch (e) {
              if (
                !(e instanceof Error && (("code" in e && e.code === 11000) || e.message === "Duplicate"))
              ) {
                throw e;
              }
            }
          }

          // สร้าง Reset Token และส่งอีเมลตั้งรหัสผ่านครั้งแรก
          const resetData = await createPasswordResetToken(email);
          if (resetData) {
            const publicBase = getPublicBaseUrl(req);
            const setupUrl = `${publicBase}/reset-password/${resetData.token}`;
            const gmailUser = process.env.GMAIL_USER?.trim();
            const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();

            if (gmailUser && gmailPass) {
              const transporter = nodemailer.createTransport({
                service: "gmail",
                auth: { user: gmailUser, pass: gmailPass },
              });
              await transporter.sendMail({
                from: `"AAG+ Learning" <${gmailUser}>`,
                to: email,
                subject: "[AAG+ Learning] ยินดีต้อนรับ - กรุณากำหนดรหัสผ่านสำหรับการใช้งานครั้งแรก",
                html: `
                  <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff;">
                    <h2 style="color: #064e3b; margin-bottom: 12px;">ยินดีต้อนรับสู่ AAG+ Learning</h2>
                    <p style="color: #334155; font-size: 15px;">สวัสดีคุณ <b>${account.name || email}</b>,</p>
                    <p style="color: #475569; font-size: 14px; line-height: 1.6;">
                      ระบบได้ลงทะเบียนบัญชีองค์กรของคุณเรียบร้อยแล้ว กรุณากดปุ่มด้านล่างเพื่อกำหนดรหัสผ่านสำหรับการเข้าสู่ระบบ:
                    </p>
                    <div style="text-align: center; margin: 28px 0;">
                      <a href="${setupUrl}" style="background-color: #047857; color: white; padding: 13px 26px; border-radius: 10px; text-decoration: none; font-weight: bold; display: inline-block;">
                        กำหนดรหัสผ่านครั้งแรก
                      </a>
                    </div>
                    <p style="color: #94a3b8; font-size: 12px;">* ลิงก์นี้จะหมดอายุภายใน 1 ชั่วโมง</p>
                  </div>
                `,
              }).catch((mailErr) => console.warn("Failed to send first-time email:", mailErr));
            }
          }

          return json({
            ok: true,
            isFirstTime: true,
            message: "ระบบได้ส่งลิงก์สำหรับกำหนดรหัสผ่านไปยังอีเมลของคุณเรียบร้อยแล้ว กรุณาตรวจสอบกล่องข้อความ",
          });
        }

        if (isEnvAdminLogin) {
          if (!account) {
            account = {
              id: "admin-initial",
              name: "ผู้ดูแลระบบ AAG+",
              email,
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
          return json({ error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }, 401);
        }
      }
      const r = json({
        user: safeUser(account),
        needsOnboarding: !account.company,
      });
      r.cookies.set(
        "aag_session",
        signSession(account.id, normalizeRole(account.role)),
        {
          httpOnly: true,
          secure: isHttpsRequest(req),
          sameSite: "lax",
          maxAge: 604800,
          path: "/",
        },
      );
      return r;
    }
    if (!user) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
    const isCourseTargetMatch = (
      targetRole: string | undefined,
      userRole: Role,
    ) => {
      const normUser = normalizeRole(userRole);
      if (!targetRole || targetRole === "all") return true;
      if (targetRole === "learner" || targetRole === "employee")
        return normUser === "employee";
      return targetRole === normUser;
    };
    if (route === "courses" && method === "GET") {
      const companyQuery = normalizeCompanyCode(
        req.nextUrl.searchParams.get("company"),
      );
      const userCompany = normalizeCompanyCode(
        user.companyId || user.company || "",
      );
      const isSuperAdmin = isAdminRole(user.role);
      const isManager = user.role === "manager";

      const all = await allCourses();
      let visible = isSuperAdmin || isManager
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
        // Super Admin can view all or filter by requested companyQuery
        if (companyQuery) {
          visible = visible.filter((c) => {
            const cCompany = normalizeCompanyCode(
              c.companyId || c.company || resolveCourseCompany(c),
            );
            return (
              cCompany === companyQuery ||
              cCompany === "ALL" ||
              cCompany === "all"
            );
          });
        }
      } else {
        // Employee & Manager: filter strictly by user's company or Global/All
        const effectiveCompany = userCompany || "AGE";
        visible = visible.filter((c) => {
          const cCompany = normalizeCompanyCode(
            c.companyId || c.company || resolveCourseCompany(c),
          );
          return (
            cCompany === effectiveCompany ||
            cCompany === "ALL" ||
            cCompany === "all" ||
            !cCompany
          );
        });
      }

      return json({ courses: visible.map(publicCourse) });
    }
    if (route === "courses" && ["POST", "PUT"].includes(method)) {
      if (!canManageCourses(user.role))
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
      const userComp = user.companyId || user.company || "AGE";

      // Manager MUST create courses belonging strictly to their own company
      if (!isSuperAdmin) {
        data.company = userComp as Company;
        data.companyId = userComp;
      } else {
        data.companyId = data.companyId || data.company;
      }

      const id = method === "POST" ? randomUUID() : String(b.id || "");
      if (method === "PUT") {
        const existing = await courseById(id);
        if (!existing) return json({ error: "ไม่พบคอร์ส" }, 404);
        const existingComp = existing.companyId || existing.company || resolveCourseCompany(existing);
        if (!isSuperAdmin && userComp !== existingComp) {
          return json(
            { error: "คุณไม่มีสิทธิ์แก้ไขหลักสูตรของบริษัทอื่น" },
            403,
          );
        }
        data.createdAt = existing.createdAt || data.createdAt || new Date().toISOString();
        data.updatedAt = new Date().toISOString();
      } else {
        data.createdAt = data.createdAt || new Date().toISOString();
        data.updatedAt = new Date().toISOString();
      }
      await mutateCourse(id, data);
      return json({ ok: true, id });
    }
    if (route === "progress" && method === "GET")
      return json({ progress: await getProgress(user.id) });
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
      const companyMatch =
        isAdminRole(user.role) ||
        !user.company ||
        user.company === courseCompany ||
        (user.allowedCompanies && user.allowedCompanies.includes(courseCompany));

      if (!canManageCourses(user.role) && (!roleMatch || !assignedMatch || !companyMatch))
        return json({ error: "ไม่มีสิทธิ์เข้าถึงคอร์สนี้" }, 403);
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
      if (
        lesson.videoUrl &&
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
      const quizCompanyMatch =
        isAdminRole(user.role) ||
        !user.company ||
        user.company === quizCourseCompany ||
        (user.allowedCompanies && user.allowedCompanies.includes(quizCourseCompany));

      if (!canManageCourses(user.role) && (!quizRoleMatch || !quizAssignedMatch || !quizCompanyMatch))
        return json({ error: "ไม่มีสิทธิ์เข้าถึงคอร์สนี้" }, 403);
      const p = (await getProgress(user.id)).find((p) => p.courseId === c.id);
      if (!c.lessons.every((l) => p?.completed?.includes(l.id)))
        return json({ error: "กรุณาเรียนให้ครบทุกบทก่อนทำแบบทดสอบ" }, 400);
      const passed = b.answer === c.quiz.answer;
      if (passed) await saveProgress(user.id, c.id, { passed: true });
      return json({ passed });
    }
    if (route.startsWith("admin/")) {
      if (!canManageCourses(user.role))
        return json(
          {
            error:
              route === "admin/courses"
                ? "ไม่มีสิทธิ์ในการสร้างหลักสูตร"
                : "เฉพาะผู้ดูแลระบบหรือผู้จัดการเรียนเท่านั้น",
          },
          403,
        );
      if (route === "admin/upload" && method === "POST") {
        const formData = await req.formData();
        const file = formData.get("video");
        if (!file || !(file instanceof File))
          return json({ error: "ไม่พบไฟล์วิดีโอ" }, 400);
        if (file.size > 100 * 1024 * 1024)
          return json({ error: "ไฟล์วิดีโอต้องมีขนาดไม่เกิน 100MB" }, 400);
        const nameLower = file.name.toLowerCase();
        const ext = nameLower.endsWith(".mp4")
          ? "mp4"
          : nameLower.endsWith(".webm")
            ? "webm"
            : "";
        if (!ext)
          return json({ error: "รองรับเฉพาะไฟล์ MP4 หรือ WebM เท่านั้น" }, 400);
        const safeBase = `upload-${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
        const videosDir = join(process.cwd(), "public", "videos");
        await mkdir(videosDir, { recursive: true });
        const filePath = join(videosDir, safeBase);
        const buffer = Buffer.from(await file.arrayBuffer());
        await writeFile(filePath, buffer);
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
        else if (nameLower.endsWith(".mov")) { ext = "mp4"; isVideo = true; }
        if (!ext)
          return json(
            {
              error:
                "รองรับเฉพาะไฟล์รูปภาพ (.jpg, .jpeg, .png, .webp) หรือวิดีโอ (.mp4, .webm) เท่านั้น",
            },
            400,
          );
        const maxLimit = isVideo ? 100 * 1024 * 1024 : 15 * 1024 * 1024;
        if (file.size > maxLimit)
          return json(
            {
              error: isVideo
                ? "ไฟล์วิดีโอหน้าปกต้องมีขนาดไม่เกิน 100MB"
                : "ไฟล์รูปภาพหน้าปกต้องมีขนาดไม่เกิน 15MB",
            },
            400,
          );
        const safeBase = `cover-${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
        const targetDir = isVideo
          ? join(process.cwd(), "public", "videos")
          : join(process.cwd(), "public", "images", "courses");
        await mkdir(targetDir, { recursive: true });
        const filePath = join(targetDir, safeBase);
        const buffer = Buffer.from(await file.arrayBuffer());
        await writeFile(filePath, buffer);
        const url = isVideo
          ? `/videos/${safeBase}`
          : `/images/courses/${safeBase}`;
        return json({ ok: true, url, filename: safeBase, isVideo });
      }
      if (route === "user/select-company" && method === "POST") {
        const b = await req.json();
        const selectedCompany = b.company;
        if (!["AGE", "AAG+", "ABM"].includes(selectedCompany)) {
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

      if (route === "admin/report" && method === "GET") {
        const allUsers = await report();
        if (user.role === "manager" && (user.companyId || user.company)) {
          const comp = user.companyId || user.company;
          return json({
            users: allUsers.filter((u) => (u.companyId || u.company) === comp),
          });
        }
        return json({ users: allUsers });
      }
      if (route === "admin/users" && method === "POST") {
        if (!isAdminRole(user.role))
          return json({ error: "เฉพาะผู้ดูแลระบบเท่านั้น" }, 403);
        const b = await req.json();
        const email = String(b.email || "").trim().toLowerCase();
        const password = String(b.password || "");
        const name = String(b.name || "").trim();
        const role: Role = normalizeRole(String(b.role || "employee"));
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
          return json({ error: "รูปแบบอีเมลไม่ถูกต้อง" }, 400);
        if (password.length < 10)
          return json({ error: "รหัสผ่านต้องมีอย่างน้อย 10 ตัวอักษร" }, 400);
        if (!name)
          return json({ error: "กรุณาระบุชื่อผู้ใช้งาน" }, 400);
        const assignedCourses = Array.isArray(b.assignedCourses)
          ? b.assignedCourses.map(String)
          : undefined;
        const newUser: User = {
          id: randomUUID(),
          name: name.slice(0, 100),
          email,
          password: hashPassword(password),
          role,
          ...(assignedCourses ? { assignedCourses } : {}),
        };
        try {
          await addUser(newUser);
        } catch (e) {
          if (
            e instanceof Error &&
            (("code" in e && e.code === 11000) || e.message === "Duplicate")
          )
            return json({ error: "อีเมลนี้มีบัญชีแล้ว" }, 409);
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
          if (!isAdminRole(user.role))
            return json({ error: "เฉพาะผู้ดูแลระบบเท่านั้นที่เปลี่ยนบทบาทได้" }, 403);
          const targetRole: Role = normalizeRole(String(b.role || "employee"));
          await updateUserRole(targetUserId, targetRole);
        }
        if ("assignedCourses" in b && Array.isArray(b.assignedCourses)) {
          await updateUserCourses(targetUserId, b.assignedCourses.map(String));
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
        const id = method === "POST" ? randomUUID() : String(b.id || "");
        if (method === "PUT") {
          const existing = await courseById(id);
          if (!existing) return json({ error: "ไม่พบคอร์ส" }, 404);
          if (
            !isAdminRole(user.role) &&
            user.company &&
            user.company !== resolveCourseCompany(existing)
          ) {
            return json(
              { error: "คุณไม่มีสิทธิ์แก้ไขหลักสูตรของบริษัทอื่น" },
              403,
            );
          }
          data.createdAt = existing.createdAt || data.createdAt || new Date().toISOString();
          data.updatedAt = new Date().toISOString();
        } else {
          data.createdAt = data.createdAt || new Date().toISOString();
          data.updatedAt = new Date().toISOString();
        }
        await mutateCourse(id, data);
        return json({ ok: true, id });
      }
      if (path[1] === "courses" && path[2] && method === "DELETE") {
        const existing = await courseById(path[2]);
        if (!existing) return json({ error: "ไม่พบคอร์ส" }, 404);
        if (
          !isAdminRole(user.role) &&
          user.company &&
          user.company !== resolveCourseCompany(existing)
        ) {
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
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
