import { unlink } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { database, demo, memory } from "./store.ts";
import {
  normalizeCompanyCode,
  resolveCourseCompany,
  type Course,
  type User,
} from "./types.ts";

export const BUILTIN_COMPANY_IDS = new Set(["AGE", "ABM", "AAG+"]);

const ALLOWED_LOCAL_ASSET_PREFIXES = [
  "/videos/",
  "/pdfs/",
  "/uploads/",
  "/images/courses/",
  "/images/logos/",
  "/images/banners/",
];

const PROTECTED_STATIC_ASSET_PATTERNS: RegExp[] = [
  /^\/images\/logos\/(age|aag|abm)-logo\.png$/i,
  /^\/images\/banners\/(age|aag|abm)-real-banner\.jpg$/i,
  /^\/images\/courses\/(age|aag|abm)-real-\d+\.(jpg|jpeg|png|webp)$/i,
  /^\/images\/courses\/fallback-[a-z0-9_-]+\.(jpg|jpeg|png|webp)$/i,
  /^\/videos\/learning-demo(?:-poster)?\.(mp4|webm|jpg|jpeg|png)$/i,
  /^\/videos\/curriculum-[a-z0-9._-]+\.(mp4|webm|jpg|jpeg|png)$/i,
];

interface CompaniesGlobalStore {
  aagCompanies?: Array<{
    id: string;
    name?: string;
    shortName?: string;
    badge?: string;
    logo?: string;
    logoUrl?: string;
    banner?: string;
    bannerUrl?: string;
    [key: string]: unknown;
  }>;
  aagCompaniesDbCache?: { data: any[]; expiresAt: number } | null;
  aagCategories?: Array<{
    id?: string;
    name?: string;
    companyCode?: string;
    [key: string]: unknown;
  }>;
}

function getCompaniesGlobal(): CompaniesGlobalStore {
  return globalThis as unknown as CompaniesGlobalStore;
}

export function invalidateCompanyCaches() {
  const g = getCompaniesGlobal();
  g.aagCompaniesDbCache = null;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface LocalDiskAsset {
  /** Path แบบ Canonical ใต้ public/ เช่น /videos/upload-123.mp4 */
  normalizedRelPath: string;
  /** Absolute path บนดิสก์ */
  diskPath: string;
}

export function isProtectedBuiltinAsset(normalizedRelPath: string): boolean {
  return PROTECTED_STATIC_ASSET_PATTERNS.some((re) =>
    re.test(normalizedRelPath),
  );
}

/**
 * แปลง URL สื่อท้องถิ่น (/api/videos/..., /videos/..., /pdfs/..., /uploads/..., /images/...)
 * เป็น Canonical path และ Absolute path ใต้ public/ อย่างปลอดภัย (ป้องกัน Path Traversal)
 */
export function extractLocalDiskAsset(
  rawUrl?: string | null,
  rootDir = process.cwd(),
): LocalDiskAsset | null {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return null;

  // ไม่แตะ URL ภายนอก หรือ Base64 Data URI
  if (
    /^(?:https?:|data:|blob:)/i.test(trimmed) ||
    trimmed.includes("\\") ||
    trimmed.includes("\0")
  ) {
    return null;
  }

  let pathname = trimmed.split(/[?#]/)[0];
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  // แปลง /api/videos/<file> ให้ชี้ไปที่ไฟล์เดียวกันใน /videos/<file>
  if (pathname.startsWith("/api/videos/")) {
    pathname = `/videos/${pathname.slice("/api/videos/".length)}`;
  }

  if (
    !pathname.startsWith("/") ||
    pathname.includes("..") ||
    pathname.includes("\\")
  ) {
    return null;
  }

  const isAllowedPrefix = ALLOWED_LOCAL_ASSET_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix),
  );
  if (!isAllowedPrefix) {
    return null;
  }

  const publicDir = resolve(rootDir, "public");
  const relativeFromPublic = pathname.slice(1);
  const diskPath = resolve(publicDir, relativeFromPublic);

  if (diskPath === publicDir || !diskPath.startsWith(`${publicDir}${sep}`)) {
    return null;
  }

  return {
    normalizedRelPath: pathname,
    diskPath,
  };
}

export function collectCompanyLocalAssets(
  company:
    | {
        logo?: string | null;
        logoUrl?: string | null;
        banner?: string | null;
        bannerUrl?: string | null;
      }
    | null
    | undefined,
  rootDir = process.cwd(),
): LocalDiskAsset[] {
  if (!company) return [];
  const urls = [
    company.logo,
    company.logoUrl,
    company.banner,
    company.bannerUrl,
  ];
  const results: LocalDiskAsset[] = [];
  for (const url of urls) {
    const parsed = extractLocalDiskAsset(url, rootDir);
    if (parsed) results.push(parsed);
  }
  return results;
}

export function collectCourseLocalAssets(
  course: Partial<Course> | null | undefined,
  rootDir = process.cwd(),
): LocalDiskAsset[] {
  if (!course) return [];
  const results: LocalDiskAsset[] = [];
  const pushUrl = (url?: string | null) => {
    const parsed = extractLocalDiskAsset(url, rootDir);
    if (parsed) results.push(parsed);
  };

  pushUrl(course.thumbnail);
  if (Array.isArray(course.lessons)) {
    for (const lesson of course.lessons) {
      pushUrl(lesson.videoUrl);
      pushUrl(lesson.pdfUrl);
      pushUrl(lesson.attachmentUrl);
      pushUrl(lesson.thumbnail);
    }
  }
  return results;
}

/**
 * ดึงชุดรหัสบริษัทที่ยังมีอยู่จริงในระบบ ณ ปัจจุบัน (อ่านตรงจาก MongoDB ไม่ผ่าน Cache เก่า)
 */
export async function loadLiveCompanyIds(): Promise<Set<string>> {
  const ids = new Set<string>(BUILTIN_COMPANY_IDS);
  const g = getCompaniesGlobal();

  if (demo) {
    if (Array.isArray(g.aagCompanies)) {
      for (const c of g.aagCompanies) {
        const code = normalizeCompanyCode(c?.id);
        if (code) ids.add(code);
      }
    }
    for (const course of memory().courses) {
      const code = normalizeCompanyCode(
        course.company || course.companyCode || course.companyId,
      );
      if (code && code !== "ALL") ids.add(code);
    }
    return ids;
  }

  try {
    const db = await database();
    const [companyDocs, courseCompanies] = await Promise.all([
      db
        .collection("companies")
        .find({}, { projection: { _id: 0, id: 1, code: 1 } })
        .toArray(),
      db.collection("courses").distinct("company"),
    ]);
    for (const doc of companyDocs as Array<{ id?: string; code?: string }>) {
      const code = normalizeCompanyCode(doc.id || doc.code);
      if (code) ids.add(code);
    }
    for (const raw of courseCompanies as unknown[]) {
      const code = normalizeCompanyCode(String(raw || ""));
      if (code && code !== "ALL") ids.add(code);
    }
  } catch {
    // Fallback หากเชื่อมต่อฐานข้อมูลไม่ได้ชั่วคราว
    if (Array.isArray(g.aagCompanies)) {
      for (const c of g.aagCompanies) {
        const code = normalizeCompanyCode(c?.id);
        if (code) ids.add(code);
      }
    }
  }

  return ids;
}

/**
 * ตรวจสอบว่าบริษัทที่ระบุยังมีอยู่จริงในระบบ (Collection companies / Default companies) หรือไม่
 */
export async function companyExistsInSystem(
  rawCompanyCode?: string | null,
): Promise<boolean> {
  const code = normalizeCompanyCode(rawCompanyCode);
  if (!code || code === "ALL") return false;
  if (BUILTIN_COMPANY_IDS.has(code)) return true;

  const g = getCompaniesGlobal();
  if (demo) {
    const inCompanies = Boolean(
      Array.isArray(g.aagCompanies) &&
        g.aagCompanies.some((c) => normalizeCompanyCode(c?.id) === code),
    );
    if (inCompanies) return true;
    return memory().courses.some(
      (course) =>
        normalizeCompanyCode(
          course.company || course.companyCode || course.companyId,
        ) === code,
    );
  }

  try {
    const db = await database();
    const ciRegex = new RegExp(`^\\s*${escapeRegex(code)}\\s*$`, "i");
    const found = await db.collection("companies").findOne(
      {
        $or: [{ id: code }, { id: ciRegex }, { code }],
      },
      { projection: { _id: 1, id: 1 } },
    );
    if (found) return true;
    const courseFound = await db.collection("courses").findOne(
      {
        $or: [{ company: code }, { companyId: code }, { companyCode: code }],
      },
      { projection: { _id: 1 } },
    );
    return Boolean(courseFound);
  } catch {
    return Boolean(
      Array.isArray(g.aagCompanies) &&
        g.aagCompanies.some((c) => normalizeCompanyCode(c?.id) === code),
    );
  }
}

export interface CascadeDeleteCompanySummary {
  deletedId: string;
  deletedCoursesCount: number;
  updatedSharedCoursesCount: number;
  updatedUsersCount: number;
  deletedProgressCount: number;
  deletedCategoriesCount: number;
  deletedFilesCount: number;
  deletedFiles: string[];
}

type ExtendedCourseDoc = Course & {
  companies?: string[];
  companyIds?: string[];
};

type ExtendedUserDoc = User & {
  companyIds?: string[];
  primaryCompanyId?: string | null;
  activeCompanyId?: string | null;
};

function getCourseCompanyList(course: ExtendedCourseDoc): string[] {
  const multi = Array.isArray(course.companyIds)
    ? course.companyIds
    : Array.isArray(course.companies)
      ? course.companies
      : null;

  if (multi && multi.length > 0) {
    return Array.from(
      new Set(multi.map((c) => normalizeCompanyCode(c)).filter(Boolean)),
    );
  }

  const single = normalizeCompanyCode(
    course.company || course.companyCode || course.companyId || resolveCourseCompany(course),
  );
  return single ? [single] : [];
}

/**
 * ลบบริษัทแบบ Cascade Delete ครบทั้ง MongoDB และไฟล์สื่อบนดิสก์ (โลโก้, ปกคอร์ส, วิดีโอ, PDF)
 * โดยตรวจสอบก่อนลบไฟล์ว่าไม่ได้ใช้งานร่วมกับบริษัทหรือคอร์สอื่น
 */
export async function cascadeDeleteCompany(
  rawCompanyId: string,
  options?: { rootDir?: string },
): Promise<CascadeDeleteCompanySummary> {
  const targetId = normalizeCompanyCode(rawCompanyId);
  if (!targetId) {
    throw new Error("กรุณาระบุรหัสบริษัทที่ต้องการลบ");
  }
  if (BUILTIN_COMPANY_IDS.has(targetId)) {
    throw new Error("ไม่สามารถลบบริษัทหลักของระบบได้");
  }

  const rootDir = options?.rootDir || process.cwd();
  const g = getCompaniesGlobal();
  const targetCiRegex = new RegExp(`^\\s*${escapeRegex(targetId)}\\s*$`, "i");

  // 1. รวบรวมข้อมูลบริษัทและคอร์สทั้งหมดก่อนลบ เพื่อเก็บรายการไฟล์ที่ผูกกับบริษัทนี้และไฟล์ที่ยังถูกใช้งานร่วมกับที่อื่น
  const candidateAssets = new Map<string, LocalDiskAsset>();
  const inUseRelPaths = new Set<string>();

  const registerCandidate = (asset: LocalDiskAsset) => {
    candidateAssets.set(asset.normalizedRelPath.toLowerCase(), asset);
  };
  const registerInUse = (asset: LocalDiskAsset) => {
    inUseRelPaths.add(asset.normalizedRelPath.toLowerCase());
  };

  let deletedCourseIds: string[] = [];
  let updatedSharedCoursesCount = 0;
  let updatedUsersCount = 0;
  let deletedProgressCount = 0;
  let deletedCategoriesCount = 0;

  if (demo) {
    const store = memory();
    const allCompaniesList = Array.isArray(g.aagCompanies)
      ? g.aagCompanies
      : [];

    for (const comp of allCompaniesList) {
      const code = normalizeCompanyCode(comp.id);
      const assets = collectCompanyLocalAssets(comp, rootDir);
      if (code === targetId) {
        assets.forEach(registerCandidate);
      } else {
        assets.forEach(registerInUse);
      }
    }

    const nextCourses: Course[] = [];
    for (const rawCourse of store.courses as ExtendedCourseDoc[]) {
      const courseCompanies = getCourseCompanyList(rawCourse);
      if (courseCompanies.includes(targetId)) {
        const remainingForCourse = courseCompanies.filter((c) => c !== targetId);
        if (remainingForCourse.length > 0) {
          // คอร์สที่แชร์หลายบริษัท: ดึงเฉพาะ companyId นี้ออก ไม่ลบคอร์ส
          const nextPrimary = remainingForCourse[0];
          const updatedCourse: ExtendedCourseDoc = {
            ...rawCourse,
            ...(Array.isArray(rawCourse.companyIds)
              ? { companyIds: remainingForCourse }
              : {}),
            ...(Array.isArray(rawCourse.companies)
              ? { companies: remainingForCourse }
              : {}),
            company:
              normalizeCompanyCode(rawCourse.company) === targetId
                ? nextPrimary
                : rawCourse.company,
            companyId:
              normalizeCompanyCode(rawCourse.companyId) === targetId
                ? nextPrimary
                : rawCourse.companyId,
            companyCode:
              normalizeCompanyCode(rawCourse.companyCode) === targetId
                ? nextPrimary
                : rawCourse.companyCode,
          };
          nextCourses.push(updatedCourse);
          updatedSharedCoursesCount += 1;
          collectCourseLocalAssets(updatedCourse, rootDir).forEach(registerInUse);
        } else {
          // คอร์สเฉพาะบริษัทนี้: ลบทิ้งทั้งหมด
          deletedCourseIds.push(rawCourse.id);
          collectCourseLocalAssets(rawCourse, rootDir).forEach(registerCandidate);
        }
      } else {
        nextCourses.push(rawCourse);
        collectCourseLocalAssets(rawCourse, rootDir).forEach(registerInUse);
      }
    }

    store.courses = nextCourses;

    // ลบ Progress / VideoProgress / PDFProgress / Certificates ของคอร์สที่ถูกลบ
    if (deletedCourseIds.length > 0) {
      const deletedSet = new Set(deletedCourseIds);
      const beforeProg = store.progress.length;
      store.progress = store.progress.filter((p) => !deletedSet.has(p.courseId));
      deletedProgressCount += beforeProg - store.progress.length;
      store.videoProgress = store.videoProgress.filter(
        (v) => !deletedSet.has(v.courseId),
      );
      if (Array.isArray(store.pdfProgress)) {
        store.pdfProgress = store.pdfProgress.filter(
          (p) => !deletedSet.has(p.courseId),
        );
      }
    }

    // ลบหมวดหมู่ของบริษัทนี้
    if (Array.isArray(g.aagCategories)) {
      const beforeCat = g.aagCategories.length;
      g.aagCategories = g.aagCategories.filter(
        (cat) => normalizeCompanyCode(cat.companyCode) !== targetId,
      );
      deletedCategoriesCount = beforeCat - g.aagCategories.length;
    }

    // ลบการแจ้งเตือนที่ชี้ไปยังคอร์สหรือบริษัทที่ถูกลบ
    if (Array.isArray(store.notifications)) {
      const deletedSet = new Set(deletedCourseIds);
      store.notifications = store.notifications.filter((n) => {
        const link = String(n.link || "");
        if (link.includes(`company=${targetId}`)) return false;
        for (const cid of deletedSet) {
          if (link.includes(cid)) return false;
        }
        return true;
      });
    }

    // อัปเดต User ทุกคนที่ผูกกับบริษัทนี้
    const deletedCourseSet = new Set(deletedCourseIds);
    for (const u of store.users as ExtendedUserDoc[]) {
      let modified = false;

      if (normalizeCompanyCode(u.company) === targetId) {
        delete u.company;
        modified = true;
      }
      if (normalizeCompanyCode(u.companyId) === targetId) {
        delete u.companyId;
        modified = true;
      }
      if (normalizeCompanyCode(u.primaryCompanyId) === targetId) {
        delete u.primaryCompanyId;
        modified = true;
      }
      if (normalizeCompanyCode(u.activeCompanyId) === targetId) {
        delete u.activeCompanyId;
        modified = true;
      }
      if (Array.isArray(u.allowedCompanies)) {
        const nextAllowed = u.allowedCompanies.filter(
          (c) => normalizeCompanyCode(c) !== targetId,
        );
        if (nextAllowed.length !== u.allowedCompanies.length) {
          u.allowedCompanies = nextAllowed;
          modified = true;
        }
      }
      if (Array.isArray(u.companyIds)) {
        const nextIds = u.companyIds.filter(
          (c) => normalizeCompanyCode(c) !== targetId,
        );
        if (nextIds.length !== u.companyIds.length) {
          u.companyIds = nextIds;
          modified = true;
        }
      }
      if (Array.isArray(u.assignedCourses) && deletedCourseSet.size > 0) {
        const nextAssigned = u.assignedCourses.filter(
          (cid) => !deletedCourseSet.has(cid),
        );
        if (nextAssigned.length !== u.assignedCourses.length) {
          u.assignedCourses = nextAssigned;
          modified = true;
        }
      }

      if (modified) {
        updatedUsersCount += 1;
      }
    }

    if (Array.isArray(g.aagCompanies)) {
      g.aagCompanies = g.aagCompanies.filter(
        (c) => normalizeCompanyCode(c.id) !== targetId,
      );
    }
  } else {
    const db = await database();

    // A. ดึงรายการบริษัททั้งหมดจาก MongoDB
    const allCompanyDocs = await db.collection("companies").find({}).toArray();
    for (const comp of allCompanyDocs as any[]) {
      const code = normalizeCompanyCode(comp.id || comp.code);
      const assets = collectCompanyLocalAssets(comp, rootDir);
      if (code === targetId) {
        assets.forEach(registerCandidate);
      } else {
        assets.forEach(registerInUse);
      }
    }
    // ตรวจ memory ด้วยเผื่อมีไฟล์ใน company cache
    if (Array.isArray(g.aagCompanies)) {
      for (const comp of g.aagCompanies) {
        const code = normalizeCompanyCode(comp.id);
        const assets = collectCompanyLocalAssets(comp, rootDir);
        if (code === targetId) {
          assets.forEach(registerCandidate);
        } else {
          assets.forEach(registerInUse);
        }
      }
    }

    // B. ดึงคอร์สทั้งหมดมาจำแนกคอร์สเฉพาะบริษัท vs คอร์สที่แชร์หลายบริษัท
    const allCourseDocs = (await db
      .collection("courses")
      .find({})
      .toArray()) as unknown as Array<ExtendedCourseDoc & { _id?: unknown }>;

    const sharedCourseUpdates: Array<{
      filter: Record<string, unknown>;
      setFields: Record<string, unknown>;
    }> = [];

    for (const courseDoc of allCourseDocs) {
      const courseCompanies = getCourseCompanyList(courseDoc);
      if (courseCompanies.includes(targetId)) {
        const remainingForCourse = courseCompanies.filter((c) => c !== targetId);
        if (remainingForCourse.length > 0) {
          const nextPrimary = remainingForCourse[0];
          const setFields: Record<string, unknown> = {
            updatedAt: new Date().toISOString(),
          };
          if (Array.isArray(courseDoc.companyIds)) {
            setFields.companyIds = remainingForCourse;
          }
          if (Array.isArray(courseDoc.companies)) {
            setFields.companies = remainingForCourse;
          }
          if (normalizeCompanyCode(courseDoc.company) === targetId) {
            setFields.company = nextPrimary;
          }
          if (normalizeCompanyCode(courseDoc.companyId) === targetId) {
            setFields.companyId = nextPrimary;
          }
          if (normalizeCompanyCode(courseDoc.companyCode) === targetId) {
            setFields.companyCode = nextPrimary;
          }
          sharedCourseUpdates.push({
            filter: courseDoc.id ? { id: courseDoc.id } : { _id: courseDoc._id },
            setFields,
          });
          collectCourseLocalAssets(courseDoc, rootDir).forEach(registerInUse);
        } else {
          if (courseDoc.id) deletedCourseIds.push(courseDoc.id);
          collectCourseLocalAssets(courseDoc, rootDir).forEach(registerCandidate);
        }
      } else {
        collectCourseLocalAssets(courseDoc, rootDir).forEach(registerInUse);
      }
    }

    // C. ลบบริษัทออกจาก Collection companies
    await db.collection("companies").deleteMany({
      $or: [{ id: targetId }, { id: targetCiRegex }, { code: targetId }],
    });

    // D. ลบคอร์สของบริษัทนี้โดยเฉพาะ + อัปเดตคอร์สที่แชร์หลายบริษัท
    if (deletedCourseIds.length > 0) {
      await db
        .collection("courses")
        .deleteMany({ id: { $in: deletedCourseIds } });
    }
    for (const item of sharedCourseUpdates) {
      await db
        .collection("courses")
        .updateOne(item.filter, { $set: item.setFields });
      updatedSharedCoursesCount += 1;
    }

    // E. ลบประวัติการเรียน (progress), video_progress, pdf_progress และคอลเลกชันเสริมที่ผูกกับคอร์ส/บริษัทนี้
    if (deletedCourseIds.length > 0) {
      const [progRes] = await Promise.all([
        db
          .collection("progress")
          .deleteMany({ courseId: { $in: deletedCourseIds } }),
        db
          .collection("video_progress")
          .deleteMany({ courseId: { $in: deletedCourseIds } }),
        db
          .collection("pdf_progress")
          .deleteMany({ courseId: { $in: deletedCourseIds } }),
        db
          .collection("certificates")
          .deleteMany({
            $or: [
              { courseId: { $in: deletedCourseIds } },
              { companyId: targetId },
              { company: targetId },
            ],
          })
          .catch(() => null),
        db
          .collection("enrollments")
          .deleteMany({
            $or: [
              { courseId: { $in: deletedCourseIds } },
              { companyId: targetId },
              { company: targetId },
            ],
          })
          .catch(() => null),
      ]);
      deletedProgressCount = progRes.deletedCount || 0;
    }

    // F. ลบหมวดหมู่เฉพาะบริษัทนี้
    const catRes = await db.collection("categories").deleteMany({
      companyCode: { $regex: targetCiRegex },
    });
    deletedCategoriesCount = catRes.deletedCount || 0;

    // G. ลบการแจ้งเตือนที่ผูกกับคอร์สหรือบริษัทที่ถูกลบ
    try {
      const notifConditions: Record<string, unknown>[] = [
        { link: new RegExp(`company=${escapeRegex(targetId)}(?:&|$)`, "i") },
      ];
      for (const cid of deletedCourseIds) {
        notifConditions.push({ link: new RegExp(escapeRegex(cid), "i") });
      }
      await db.collection("notifications").deleteMany({ $or: notifConditions });
    } catch {
      // non-fatal
    }

    // H. อัปเดต User ทุกคนที่มีบริษัทนี้: $pull จาก allowedCompanies / companyIds / assignedCourses และเคลียร์ฟิลด์บริษัทหลักหากตรงกับบริษัทที่ลบ
    const userMatchOr: Record<string, unknown>[] = [
      { company: targetCiRegex },
      { companyId: targetCiRegex },
      { primaryCompanyId: targetCiRegex },
      { activeCompanyId: targetCiRegex },
      { allowedCompanies: targetCiRegex },
      { companyIds: targetCiRegex },
    ];
    if (deletedCourseIds.length > 0) {
      userMatchOr.push({ assignedCourses: { $in: deletedCourseIds } });
    }

    const usersCol = db.collection("users");
    const affectedUsers = await usersCol
      .find(
        { $or: userMatchOr },
        {
          projection: {
            _id: 1,
            company: 1,
            companyId: 1,
            primaryCompanyId: 1,
            activeCompanyId: 1,
            allowedCompanies: 1,
            companyIds: 1,
            assignedCourses: 1,
          },
        },
      )
      .toArray();

    for (const u of affectedUsers as any[]) {
      const pullOps: Record<string, unknown> = {};
      const unsetOps: Record<string, ""> = {};

      if (Array.isArray(u.allowedCompanies)) {
        const hasTarget = u.allowedCompanies.some(
          (c: unknown) => normalizeCompanyCode(String(c || "")) === targetId,
        );
        if (hasTarget) {
          pullOps.allowedCompanies = targetCiRegex;
        }
      }
      if (Array.isArray(u.companyIds)) {
        const hasTarget = u.companyIds.some(
          (c: unknown) => normalizeCompanyCode(String(c || "")) === targetId,
        );
        if (hasTarget) {
          pullOps.companyIds = targetCiRegex;
        }
      }
      if (Array.isArray(u.assignedCourses) && deletedCourseIds.length > 0) {
        pullOps.assignedCourses = { $in: deletedCourseIds };
      }
      if (normalizeCompanyCode(u.company) === targetId) {
        unsetOps.company = "";
      }
      if (normalizeCompanyCode(u.companyId) === targetId) {
        unsetOps.companyId = "";
      }
      if (normalizeCompanyCode(u.primaryCompanyId) === targetId) {
        unsetOps.primaryCompanyId = "";
      }
      if (normalizeCompanyCode(u.activeCompanyId) === targetId) {
        unsetOps.activeCompanyId = "";
      }

      const updateDoc: Record<string, unknown> = {
        $set: { updatedAt: new Date() },
      };
      if (Object.keys(pullOps).length > 0) updateDoc.$pull = pullOps;
      if (Object.keys(unsetOps).length > 0) updateDoc.$unset = unsetOps;

      if (Object.keys(pullOps).length > 0 || Object.keys(unsetOps).length > 0) {
        await usersCol.updateOne({ _id: u._id }, updateDoc);
        updatedUsersCount += 1;
      }
    }

    // อัปเดต Memory Cache ให้สอดคล้องทันที
    if (Array.isArray(g.aagCompanies)) {
      g.aagCompanies = g.aagCompanies.filter(
        (c) => normalizeCompanyCode(c.id) !== targetId,
      );
    }
    if (Array.isArray(g.aagCategories)) {
      g.aagCategories = g.aagCategories.filter(
        (cat) => normalizeCompanyCode(cat.companyCode) !== targetId,
      );
    }
  }

  invalidateCompanyCaches();

  // 2. ลบไฟล์รูปภาพ วิดีโอ และเอกสาร PDF ของบริษัทนี้ออกจากดิสก์ (เฉพาะไฟล์ที่ไม่ได้ถูกใช้งานร่วมกับคอร์ส/บริษัทอื่น และไม่ใช่ไฟล์ระบบตั้งต้น)
  const deletedFiles: string[] = [];
  for (const [lowerKey, asset] of candidateAssets.entries()) {
    if (isProtectedBuiltinAsset(asset.normalizedRelPath)) continue;
    if (inUseRelPaths.has(lowerKey)) continue;

    try {
      await unlink(asset.diskPath);
      deletedFiles.push(asset.normalizedRelPath);
    } catch {
      // ไฟล์อาจไม่มีอยู่บนดิสก์แล้ว (ENOENT) — ข้ามได้อย่างปลอดภัย
    }
  }

  return {
    deletedId: targetId,
    deletedCoursesCount: deletedCourseIds.length,
    updatedSharedCoursesCount,
    updatedUsersCount,
    deletedProgressCount,
    deletedCategoriesCount,
    deletedFilesCount: deletedFiles.length,
    deletedFiles,
  };
}
