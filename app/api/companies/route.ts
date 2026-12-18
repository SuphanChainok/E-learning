import { NextResponse, type NextRequest } from "next/server";
import { readSessionPayload } from "../../../lib/security.ts";
import { database, memory, demo, userBy } from "../../../lib/store.ts";
import {
  isAdminRole,
  normalizeCompanyCode,
  resolveCourseCompany,
} from "../../../lib/types.ts";
import { hasPermission } from "../../../lib/permissions.ts";
import {
  BUILTIN_COMPANY_IDS,
  cascadeDeleteCompany,
} from "../../../lib/company-service.ts";
import { isValidSignatureUrl } from "../../../lib/signature.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface CompanyData {
  id: string;
  name: string;
  shortName: string;
  badge: string;
  desc: string;
  logo: string;
  banner: string;
  borderActive?: string;
  bgActive?: string;
  themeColor?: string;
  primaryColor?: string;
  certificateSignatoryName?: string;
  certificateSignatoryTitle?: string;
  certificateSignatureUrl?: string;
  createdAt?: string;
}

const DEFAULT_COMPANIES: CompanyData[] = [
  {
    id: "AGE",
    name: "AGE Group",
    shortName: "AGE Group",
    badge: "AGE",
    desc: "เอเชีย กรีน เอนเนอจี (พลังงานสะอาด โลจิสติกส์ และการบริหารท่าเรือครบวงจร)",
    logo: "/images/logos/age-logo.png",
    banner: "/images/banners/age-real-banner.jpg",
    borderActive: "border-emerald-600 ring-2 ring-emerald-600/30",
    bgActive: "bg-emerald-50/40",
    themeColor: "emerald",
    primaryColor: "#005B36",
  },
  {
    id: "AAG+",
    name: "AAG+ Auto Gallery",
    shortName: "AAG+ Auto Gallery",
    badge: "AAG+",
    desc: "ศูนย์บริการและโชว์รูมมาตรฐานยานยนต์ไฟฟ้า นวัตกรรม EV และบริการหลังการขายพรีเมียม",
    logo: "/images/logos/aag-logo.png",
    banner: "/images/banners/aag-real-banner.jpg",
    borderActive: "border-amber-600 ring-2 ring-amber-600/30",
    bgActive: "bg-amber-50/40",
    themeColor: "amber",
    primaryColor: "#D97706",
  },
  {
    id: "ABM",
    name: "Asia Biomass (ABM)",
    shortName: "Asia Biomass",
    badge: "ABM",
    desc: "ผู้นำด้านการจัดหาและแปรรูปเชื้อเพลิงชีวมวลยั่งยืน เพื่ออุตสาหกรรมสีเขียว",
    logo: "/images/logos/abm-logo.png",
    banner: "/images/banners/abm-real-banner.jpg",
    borderActive: "border-teal-600 ring-2 ring-teal-600/30",
    bgActive: "bg-teal-50/40",
    themeColor: "teal",
    primaryColor: "#0284C7",
  },
];

// In-memory fallback cache + short TTL cache สำหรับ custom companies จาก MongoDB
const globals = globalThis as unknown as {
  aagCompanies?: CompanyData[];
  aagCompaniesDbCache?: { data: CompanyData[]; expiresAt: number } | null;
};
if (!globals.aagCompanies) {
  globals.aagCompanies = [...DEFAULT_COMPANIES];
}
const COMPANIES_CACHE_TTL_MS = 30_000;
function invalidateCompaniesCache() {
  globals.aagCompaniesDbCache = null;
}

// Helper: ดึงจำนวน Users และ Courses ของแต่ละบริษัท
async function getCompanyCounts() {
  let userCompanies: string[] = [];
  let courseCompanies: string[] = [];

  if (!demo) {
    try {
      const db = await database();
      const [uDocs, cDocs] = await Promise.all([
        db.collection("users").find({}, { projection: { company: 1, companyId: 1 } }).toArray(),
        db.collection("courses").find({}, { projection: { id: 1, company: 1, companyId: 1 } }).toArray(),
      ]);
      userCompanies = uDocs.map((u: any) =>
        normalizeCompanyCode(u.companyId || u.company || ""),
      );
      courseCompanies = cDocs.map((c: any) =>
        normalizeCompanyCode(resolveCourseCompany(c)),
      );
    } catch {
      // fallback
    }
  }

  if (userCompanies.length === 0 && courseCompanies.length === 0) {
    const mem = memory();
    userCompanies = mem.users.map((u) =>
      normalizeCompanyCode(u.companyId || u.company || ""),
    );
    courseCompanies = mem.courses.map((c) =>
      normalizeCompanyCode(resolveCourseCompany(c)),
    );
  }

  return { userCompanies, courseCompanies };
}

// GET: ดึงรายการบริษัททั้งหมด (รองรับ ?lite=1 เพื่อข้ามการสแกน users/courses สำหรับ Header/Context)
export async function GET(req: NextRequest) {
  try {
    const isLite =
      req.nextUrl.searchParams.get("lite") === "1" ||
      req.nextUrl.searchParams.get("counts") === "0";

    let customCompanies: CompanyData[] = [];
    if (!demo) {
      const now = Date.now();
      if (
        globals.aagCompaniesDbCache &&
        globals.aagCompaniesDbCache.expiresAt > now
      ) {
        customCompanies = globals.aagCompaniesDbCache.data;
      } else {
        try {
          const db = await database();
          const docs = await db.collection("companies").find({}).toArray();
          customCompanies = docs.map((doc: any) => {
            const normId = normalizeCompanyCode(doc.id);
            return {
              id: normId || doc.id,
              name: doc.name,
              shortName: doc.shortName || doc.name,
              badge: normalizeCompanyCode(doc.badge || normId) || doc.id,
              desc: doc.desc || "",
              logo: doc.logo || doc.logoUrl || "",
              logoUrl: doc.logoUrl || doc.logo || "",
              banner: doc.banner || doc.bannerUrl || "",
              bannerUrl: doc.bannerUrl || doc.banner || "",
              borderActive: doc.borderActive || "border-emerald-600 ring-2 ring-emerald-600/30",
              bgActive: doc.bgActive || "bg-emerald-50/40",
              themeColor: doc.themeColor || "emerald",
              primaryColor: doc.primaryColor || "#005B36",
              certificateSignatoryName:
                typeof doc.certificateSignatoryName === "string"
                  ? doc.certificateSignatoryName.trim()
                  : "",
              certificateSignatoryTitle:
                typeof doc.certificateSignatoryTitle === "string"
                  ? doc.certificateSignatoryTitle.trim()
                  : "",
              certificateSignatureUrl:
                typeof doc.certificateSignatureUrl === "string"
                  ? doc.certificateSignatureUrl.trim()
                  : "",
              createdAt: doc.createdAt || new Date().toISOString(),
            };
          });
          globals.aagCompaniesDbCache = {
            data: customCompanies,
            expiresAt: Date.now() + COMPANIES_CACHE_TTL_MS,
          };
        } catch {
          // Fallback to globals
        }
      }
    }

    // รวม default กับข้อมูลจาก MongoDB/Memory (หากมีการแก้ไขบริษัทตั้งต้น ให้ merge ค่าใหม่ทับ)
    const all: CompanyData[] = DEFAULT_COMPANIES.map((c) => ({ ...c }));
    const memoryAll = globals.aagCompanies || [];
    const overrideSources = demo
      ? [...memoryAll]
      : [...memoryAll, ...customCompanies];

    for (const c of overrideSources) {
      const normId = normalizeCompanyCode(c.id);
      const existingIdx = all.findIndex(
        (item) => normalizeCompanyCode(item.id) === normId,
      );
      if (existingIdx >= 0) {
        all[existingIdx] = { ...all[existingIdx], ...c };
      } else {
        all.push(c);
      }
    }

    if (isLite) {
      const liteList = all.map((c) => ({
        ...c,
        logoUrl: c.logo || (c as any).logoUrl || "",
        bannerUrl: c.banner || (c as any).bannerUrl || "",
      }));
      return NextResponse.json({ ok: true, companies: liteList });
    }

    // เติม Users Count และ Courses Count เฉพาะหน้าจัดการบริษัท (/admin/companies)
    const { userCompanies, courseCompanies } = await getCompanyCounts();
    const enriched = all.map((c) => {
      const targetId = normalizeCompanyCode(c.id);
      return {
        ...c,
        logoUrl: c.logo || (c as any).logoUrl || "",
        bannerUrl: c.banner || (c as any).bannerUrl || "",
        usersCount: userCompanies.filter((cid) => cid === targetId).length,
        coursesCount: courseCompanies.filter((cid) => cid === targetId).length,
      };
    });

    return NextResponse.json({ ok: true, companies: enriched });
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: true, companies: globals.aagCompanies || DEFAULT_COMPANIES },
      { status: 200 },
    );
  }
}

// POST: Admin สร้างบริษัทใหม่
export async function POST(req: NextRequest) {
  try {
    const sessionCookie = req.cookies.get("aag_session")?.value;
    if (!sessionCookie) {
      return NextResponse.json({ error: "กรุณาเข้าสู่ระบบก่อน" }, { status: 401 });
    }

    const session = readSessionPayload(sessionCookie);
    if (!session?.id) {
      return NextResponse.json({ error: "เซสชันไม่ถูกต้อง" }, { status: 401 });
    }

    // ตรวจสอบสิทธิ์จัดการบริษัท
    const currentUser = await userBy("id", session.id);
    if (
      !hasPermission(
        currentUser ?? { role: session.role ?? "employee" },
        "manage_companies",
      )
    ) {
      return NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ในการสร้างบริษัท" }, { status: 403 });
    }

    const body = await req.json();
    const rawId = (body.id || "").trim().toUpperCase();
    const name = (body.name || "").trim();
    const desc = (body.desc || "").trim();
    const shortName = (body.shortName || name).trim();
    const logo = typeof body.logo === "string" ? body.logo.trim() : "";
    const banner = typeof body.banner === "string" ? body.banner.trim() : "";
    const themeColor = body.themeColor || "emerald";
    const certificateSignatoryName =
      typeof body.certificateSignatoryName === "string"
        ? body.certificateSignatoryName.trim().slice(0, 150)
        : "";
    const certificateSignatoryTitle =
      typeof body.certificateSignatoryTitle === "string"
        ? body.certificateSignatoryTitle.trim().slice(0, 150)
        : "";
    const certificateSignatureUrl =
      typeof body.certificateSignatureUrl === "string"
        ? body.certificateSignatureUrl.trim()
        : "";
    if (certificateSignatureUrl && !isValidSignatureUrl(certificateSignatureUrl)) {
      return NextResponse.json(
        { error: "URL รูปลายเซ็นไม่ถูกต้อง" },
        { status: 400 },
      );
    }

    if (!rawId) {
      return NextResponse.json({ error: "กรุณาระบุรหัสย่อบริษัท (Company Code)" }, { status: 400 });
    }
    if (!name) {
      return NextResponse.json({ error: "กรุณาระบุชื่อบริษัท" }, { status: 400 });
    }

    const borderActiveMap: Record<string, string> = {
      emerald: "border-emerald-600 ring-2 ring-emerald-600/30",
      amber: "border-amber-600 ring-2 ring-amber-600/30",
      teal: "border-teal-600 ring-2 ring-teal-600/30",
      blue: "border-sky-600 ring-2 ring-sky-600/30",
      purple: "border-purple-600 ring-2 ring-purple-600/30",
    };

    const bgActiveMap: Record<string, string> = {
      emerald: "bg-emerald-50/40",
      amber: "bg-amber-50/40",
      teal: "bg-teal-50/40",
      blue: "bg-sky-50/40",
      purple: "bg-purple-50/40",
    };

    const newCompany: CompanyData & { logoUrl: string; bannerUrl: string } = {
      id: rawId,
      name,
      shortName,
      badge: rawId,
      desc: desc || `บริษัทในเครือ ${shortName}`,
      logo: logo || "",
      logoUrl: logo || "",
      banner: banner || "",
      bannerUrl: banner || "",
      borderActive: borderActiveMap[themeColor] || borderActiveMap.emerald,
      bgActive: bgActiveMap[themeColor] || bgActiveMap.emerald,
      themeColor,
      primaryColor: themeColor === "amber" ? "#D97706" : themeColor === "blue" ? "#0284C7" : themeColor === "purple" ? "#7C3AED" : "#005B36",
      certificateSignatoryName,
      certificateSignatoryTitle,
      certificateSignatureUrl,
      createdAt: new Date().toISOString(),
    };

    // บันทึกลง Memory
    if (!globals.aagCompanies) {
      globals.aagCompanies = [...DEFAULT_COMPANIES];
    }
    const idx = globals.aagCompanies.findIndex((c) => c.id === rawId);
    if (idx >= 0) {
      globals.aagCompanies[idx] = newCompany;
    } else {
      globals.aagCompanies.push(newCompany);
    }

    // บันทึกลง MongoDB ถ้าต่อฐานข้อมูลได้
    if (!demo) {
      try {
        const db = await database();
        await db.collection("companies").updateOne(
          { id: rawId },
          { $set: newCompany },
          { upsert: true },
        );
      } catch (err) {
        console.warn("MongoDB insert company fallback:", err);
      }
    }

    invalidateCompaniesCache();
    return NextResponse.json({ ok: true, company: newCompany });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการสร้างบริษัท" },
      { status: 500 },
    );
  }
}

// PUT: Admin แก้ไขข้อมูลบริษัท
export async function PUT(req: NextRequest) {
  try {
    const sessionCookie = req.cookies.get("aag_session")?.value;
    if (!sessionCookie) {
      return NextResponse.json({ error: "กรุณาเข้าสู่ระบบก่อน" }, { status: 401 });
    }

    const session = readSessionPayload(sessionCookie);
    if (!session?.id) {
      return NextResponse.json({ error: "เซสชันไม่ถูกต้อง" }, { status: 401 });
    }
    const currentUser = await userBy("id", session.id);
    if (
      !hasPermission(
        currentUser ?? { role: session.role ?? "employee" },
        "manage_companies",
      )
    ) {
      return NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ในการแก้ไขบริษัท" }, { status: 403 });
    }

    const body = await req.json();
    const id = (body.id || "").trim().toUpperCase();
    const name = (body.name || "").trim();
    const desc = (body.desc || "").trim();
    const shortName = (body.shortName || name).trim();
    const logo = typeof body.logo === "string" ? body.logo.trim() : "";
    const banner = typeof body.banner === "string" ? body.banner.trim() : "";
    const themeColor = body.themeColor || "emerald";
    const certificateSignatoryName =
      typeof body.certificateSignatoryName === "string"
        ? body.certificateSignatoryName.trim().slice(0, 150)
        : "";
    const certificateSignatoryTitle =
      typeof body.certificateSignatoryTitle === "string"
        ? body.certificateSignatoryTitle.trim().slice(0, 150)
        : "";
    const certificateSignatureUrl =
      typeof body.certificateSignatureUrl === "string"
        ? body.certificateSignatureUrl.trim()
        : "";
    if (certificateSignatureUrl && !isValidSignatureUrl(certificateSignatureUrl)) {
      return NextResponse.json(
        { error: "URL รูปลายเซ็นไม่ถูกต้อง" },
        { status: 400 },
      );
    }

    if (!id || !name) {
      return NextResponse.json({ error: "กรุณาระบุรหัสและชื่อบริษัท" }, { status: 400 });
    }

    const borderActiveMap: Record<string, string> = {
      emerald: "border-emerald-600 ring-2 ring-emerald-600/30",
      amber: "border-amber-600 ring-2 ring-amber-600/30",
      teal: "border-teal-600 ring-2 ring-teal-600/30",
      blue: "border-sky-600 ring-2 ring-sky-600/30",
      purple: "border-purple-600 ring-2 ring-purple-600/30",
    };

    const bgActiveMap: Record<string, string> = {
      emerald: "bg-emerald-50/40",
      amber: "bg-amber-50/40",
      teal: "bg-teal-50/40",
      blue: "bg-sky-50/40",
      purple: "bg-purple-50/40",
    };

    const updatedData: Partial<CompanyData> & {
      logoUrl: string;
      bannerUrl: string;
    } = {
      name,
      shortName,
      desc,
      logo: logo || "",
      logoUrl: logo || "",
      banner: banner || "",
      bannerUrl: banner || "",
      borderActive: borderActiveMap[themeColor] || borderActiveMap.emerald,
      bgActive: bgActiveMap[themeColor] || bgActiveMap.emerald,
      themeColor,
      primaryColor: themeColor === "amber" ? "#D97706" : themeColor === "blue" ? "#0284C7" : themeColor === "purple" ? "#7C3AED" : "#005B36",
      ...(body.certificateSignatoryName !== undefined
        ? { certificateSignatoryName }
        : {}),
      ...(body.certificateSignatoryTitle !== undefined
        ? { certificateSignatoryTitle }
        : {}),
      ...(body.certificateSignatureUrl !== undefined
        ? { certificateSignatureUrl }
        : {}),
    };

    // อัปเดต Memory
    if (globals.aagCompanies) {
      const idx = globals.aagCompanies.findIndex((c) => c.id === id);
      if (idx >= 0) {
        globals.aagCompanies[idx] = { ...globals.aagCompanies[idx], ...updatedData };
      }
    }

    // อัปเดต MongoDB
    if (!demo) {
      try {
        const db = await database();
        await db.collection("companies").updateOne(
          { id },
          { $set: updatedData },
          { upsert: true },
        );
      } catch (err) {
        console.warn("MongoDB update company fallback:", err);
      }
    }

    invalidateCompaniesCache();
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการแก้ไขข้อมูลบริษัท" },
      { status: 500 },
    );
  }
}

// DELETE: Admin ลบบริษัทแบบ Cascade Delete (ลบข้อมูลใน MongoDB + เคลียร์ User + ลบไฟล์สื่อบนดิสก์)
export async function DELETE(req: NextRequest) {
  try {
    const cookieToken = req.cookies.get("aag_session")?.value || "";
    const authHeader = req.headers.get("authorization") || "";
    const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const session = readSessionPayload(cookieToken || bearerToken);
    if (!session?.id) {
      return NextResponse.json(
        { error: "กรุณาเข้าสู่ระบบก่อน" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const currentUser = await userBy("id", session.id);
    if (
      !hasPermission(
        currentUser ?? { role: session.role ?? "employee" },
        "manage_companies",
      )
    ) {
      return NextResponse.json(
        { error: "คุณยังไม่ได้รับสิทธิ์ในการลบบริษัท" },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    const { searchParams } = new URL(req.url);
    const id = normalizeCompanyCode(searchParams.get("id") || "");

    if (!id) {
      return NextResponse.json(
        { error: "กรุณาระบุรหัสบริษัทที่ต้องการลบ" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    // ห้ามลบบริษัทตั้งต้นของระบบ
    if (BUILTIN_COMPANY_IDS.has(id)) {
      return NextResponse.json(
        { error: "ไม่สามารถลบบริษัทหลักของระบบได้" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const summary = await cascadeDeleteCompany(id);
    invalidateCompaniesCache();
    return NextResponse.json(
      { ok: true, deletedId: summary.deletedId, summary },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการลบบริษัท",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
