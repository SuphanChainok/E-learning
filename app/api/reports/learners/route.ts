import { NextResponse, type NextRequest } from "next/server";
import { readSessionPayload } from "../../../../lib/security.ts";
import {
  allCourses,
  database,
  demo,
  memory,
  userBy,
} from "../../../../lib/store.ts";
import {
  canViewLearnerReports,
  isAdminRole,
  normalizeCompanyCode,
  type PdfProgress,
  type Progress,
  type User,
  type VideoProgress,
} from "../../../../lib/types.ts";
import { hasPermission } from "../../../../lib/permissions.ts";
import { buildLearnerReports } from "../../../../lib/learner-reports.ts";
import { triggerBackgroundMicrosoftAvatarSync } from "../../../../lib/microsoft-avatar-sync.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session?.id) {
      return NextResponse.json(
        { ok: false, error: "กรุณาเข้าสู่ระบบก่อนเข้าถึงรายงานผู้เรียน" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const currentUser = await userBy("id", session.id);
    const effectiveRole = currentUser?.role ?? session.role;
    const hasReportAccess =
      canViewLearnerReports(effectiveRole) ||
      hasPermission(currentUser, "learner_reports");

    if (!hasReportAccess) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "เฉพาะผู้จัดการเรียน (Instructor/Manager) หรือผู้ดูแลระบบเท่านั้นที่สามารถดูรายงานผู้เรียนได้",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    // 1. บังคับรับค่า company แบบ Strict Match (.toUpperCase()) ห้ามดึงข้ามบริษัทเด็ดขาด
    const requestedCompany = normalizeCompanyCode(
      req.nextUrl.searchParams.get("company"),
    );
    if (!requestedCompany || requestedCompany === "ALL") {
      return NextResponse.json(
        {
          ok: false,
          error: "กรุณาระบุรหัสบริษัท (company) เพื่อดูรายงานแบบแยกบริษัท",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const courseId = req.nextUrl.searchParams.get("courseId") || "all";
    const status = req.nextUrl.searchParams.get("status") || "all";
    const search = req.nextUrl.searchParams.get("search") || "";

    const isSuperAdmin = isAdminRole(effectiveRole);
    const userCompany = normalizeCompanyCode(
      currentUser?.companyId || currentUser?.company || "",
    );
    const allowedCompanies = Array.isArray(currentUser?.allowedCompanies)
      ? currentUser.allowedCompanies
        .map((c) => normalizeCompanyCode(c))
        .filter(Boolean)
      : [];

    // ตรวจสอบสิทธิ์บริษัทสำหรับ Instructor/Manager (ห้ามแอบดูรายงานข้ามบริษัท)
    if (!isSuperAdmin) {
      const hasCompanyRestriction = Boolean(userCompany) || allowedCompanies.length > 0;
      const isPermittedCompany =
        requestedCompany === userCompany ||
        allowedCompanies.includes(requestedCompany);

      if (hasCompanyRestriction && !isPermittedCompany) {
        return NextResponse.json(
          {
            ok: false,
            error: `คุณไม่มีสิทธิ์เข้าถึงรายงานของบริษัท ${requestedCompany}`,
          },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }
    }

    // 2. โหลดข้อมูล User, Course, Progress, VideoProgress และ PdfProgress จาก MongoDB (พร้อม Fallback สู่ Demo store)
    const courses = await allCourses();
    let users: User[] = [];
    let progress: Progress[] = [];
    let videoProgress: VideoProgress[] = [];
    let pdfProgress: PdfProgress[] = [];

    if (demo) {
      const mem = memory();
      users = mem.users;
      progress = mem.progress;
      videoProgress = mem.videoProgress;
      pdfProgress = mem.pdfProgress ?? [];
    } else {
      try {
        const db = await database();
        [users, progress, videoProgress, pdfProgress] = await Promise.all([
          db
            .collection<User>("users")
            .find({}, { projection: { _id: 0, password: 0 } })
            .toArray(),
          db
            .collection<Progress>("progress")
            .find({}, { projection: { _id: 0 } })
            .toArray(),
          db
            .collection<VideoProgress>("video_progress")
            .find({}, { projection: { _id: 0 } })
            .toArray(),
          db
            .collection<PdfProgress>("pdf_progress")
            .find({}, { projection: { _id: 0 } })
            .toArray(),
        ]);
      } catch {
        const mem = memory();
        users = mem.users;
        progress = mem.progress;
        videoProgress = mem.videoProgress;
        pdfProgress = mem.pdfProgress ?? [];
      }
    }

    const report = buildLearnerReports(
      {
        users,
        courses,
        progress,
        videoProgress,
        pdfProgress,
      },
      {
        company: requestedCompany,
        courseId,
        status,
        search,
      },
    );

    triggerBackgroundMicrosoftAvatarSync(users);

    return NextResponse.json(report, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("GET /api/reports/learners error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "ไม่สามารถโหลดข้อมูลรายงานผู้เรียนได้",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
