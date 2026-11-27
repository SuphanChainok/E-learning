import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { readSessionPayload } from "../../../lib/security.ts";
import { database, demo, allCourses } from "../../../lib/store.ts";
import {
  COURSE_CATEGORIES,
  canManageCourses,
  normalizeCompanyCode,
  type CategoryItem,
} from "../../../lib/types.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_CATEGORY_NAMES: string[] = COURSE_CATEGORIES.slice(1);

const globals = globalThis as unknown as {
  aagCategories?: CategoryItem[];
  aagCategoriesDbCache?: { data: CategoryItem[]; expiresAt: number } | null;
};
if (!globals.aagCategories) {
  globals.aagCategories = [];
}
const CATEGORIES_CACHE_TTL_MS = 15_000;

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

function normalizeCategoryKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

// GET /api/categories: ดึงรายชื่อหมวดหมู่ทั้งหมด (Default + Custom จาก MongoDB + หมวดหมู่ที่มีอยู่ในคอร์สจริง)
export async function GET(req: NextRequest) {
  try {
    const companyFilter = normalizeCompanyCode(
      req.nextUrl.searchParams.get("company"),
    );

    let dbCategories: CategoryItem[] = [];
    if (!demo) {
      const now = Date.now();
      if (
        globals.aagCategoriesDbCache &&
        globals.aagCategoriesDbCache.expiresAt > now
      ) {
        dbCategories = globals.aagCategoriesDbCache.data;
      } else {
        try {
          const db = await database();
          const docs = await db
            .collection("categories")
            .find({}, { projection: { _id: 0 } })
            .sort({ createdAt: 1 })
            .toArray();
          dbCategories = docs
            .filter((d: any) => typeof d?.name === "string" && d.name.trim())
            .map((d: any) => ({
              id: String(d.id || d.name),
              name: String(d.name).trim(),
              companyCode: normalizeCompanyCode(d.companyCode || "ALL") || "ALL",
              isDefault: false,
              createdAt: d.createdAt
                ? new Date(d.createdAt).toISOString()
                : undefined,
            }));
          globals.aagCategoriesDbCache = {
            data: dbCategories,
            expiresAt: Date.now() + CATEGORIES_CACHE_TTL_MS,
          };
        } catch {
          // Fallback to in-memory categories seamlessly
        }
      }
    }

    const memoryCategories = (globals.aagCategories || []).map((c) => ({
      ...c,
      companyCode: normalizeCompanyCode(c.companyCode || "ALL") || "ALL",
    }));

    // รวมหมวดหมู่จากคอร์สที่มีอยู่จริงด้วย เพื่อไม่ให้หมวดหมู่ของคอร์สเดิมหายไป
    let courseCategoryNames: string[] = [];
    try {
      const coursesList = await allCourses(
        companyFilter ? { company: companyFilter } : undefined,
      );
      courseCategoryNames = coursesList
        .map((c) => (typeof c.category === "string" ? c.category.trim() : ""))
        .filter((name) => Boolean(name) && name !== "ทั้งหมด");
    } catch {
      courseCategoryNames = [];
    }

    const seen = new Map<string, CategoryItem>();

    // 1. หมวดหมู่พื้นฐานของระบบ
    for (const defaultName of DEFAULT_CATEGORY_NAMES) {
      const key = normalizeCategoryKey(defaultName);
      if (!seen.has(key)) {
        seen.set(key, {
          id: `default-${key}`,
          name: defaultName,
          companyCode: "ALL",
          isDefault: true,
        });
      }
    }

    // 2. หมวดหมู่ที่แอดมิน/ผู้จัดการสร้างเพิ่ม (รองรับทั้ง ALL และเฉพาะบริษัท)
    for (const item of [...dbCategories, ...memoryCategories]) {
      const itemComp = normalizeCompanyCode(item.companyCode || "ALL") || "ALL";
      if (
        companyFilter &&
        itemComp !== "ALL" &&
        itemComp !== companyFilter
      ) {
        continue;
      }
      const key = normalizeCategoryKey(item.name);
      if (!seen.has(key)) {
        seen.set(key, {
          id: item.id,
          name: item.name.trim(),
          companyCode: itemComp,
          isDefault: false,
          createdAt: item.createdAt,
        });
      }
    }

    // 3. หมวดหมู่ที่มีการใช้งานจริงในคอร์สเรียน
    for (const courseCat of courseCategoryNames) {
      const key = normalizeCategoryKey(courseCat);
      if (!seen.has(key)) {
        seen.set(key, {
          id: `course-${key}`,
          name: courseCat,
          companyCode: companyFilter || "ALL",
          isDefault: false,
        });
      }
    }

    const categories = Array.from(seen.values());
    return NextResponse.json({
      ok: true,
      categories,
      names: categories.map((c) => c.name),
    });
  } catch (err) {
    const fallbackItems: CategoryItem[] = DEFAULT_CATEGORY_NAMES.map((name) => ({
      id: `default-${normalizeCategoryKey(name)}`,
      name,
      companyCode: "ALL",
      isDefault: true,
    }));
    return NextResponse.json(
      {
        ok: true,
        categories: fallbackItems,
        names: DEFAULT_CATEGORY_NAMES,
        warning: err instanceof Error ? err.message : undefined,
      },
      { status: 200 },
    );
  }
}

// POST /api/categories: เพิ่มหมวดหมู่ใหม่ (ป้องกันชื่อซ้ำแบบ Case-insensitive)
export async function POST(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session?.id) {
      return NextResponse.json(
        { error: "กรุณาเข้าสู่ระบบก่อนสร้างหมวดหมู่" },
        { status: 401 },
      );
    }
    if (!canManageCourses(session.role)) {
      return NextResponse.json(
        { error: "เฉพาะผู้ดูแลระบบหรือผู้จัดการเรียนเท่านั้นที่สามารถเพิ่มหมวดหมู่ได้" },
        { status: 403 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawName = String(body?.name ?? "")
      .trim()
      .replace(/\s+/g, " ");

    if (rawName.length < 2 || rawName.length > 60) {
      return NextResponse.json(
        { error: "ชื่อหมวดหมู่ต้องมีความยาว 2–60 ตัวอักษร" },
        { status: 400 },
      );
    }
    if (rawName === "ทั้งหมด") {
      return NextResponse.json(
        { error: "ไม่สามารถใช้ชื่อ 'ทั้งหมด' เป็นชื่อหมวดหมู่ได้" },
        { status: 400 },
      );
    }

    const companyCode =
      normalizeCompanyCode(body?.companyCode || body?.company || "ALL") || "ALL";
    const normalizedName = normalizeCategoryKey(rawName);

    // ตรวจสอบซ้ำกับหมวดหมู่พื้นฐาน
    if (
      DEFAULT_CATEGORY_NAMES.some(
        (d) => normalizeCategoryKey(d) === normalizedName,
      )
    ) {
      return NextResponse.json(
        { error: `มีหมวดหมู่ "${rawName}" อยู่ในระบบแล้ว` },
        { status: 409 },
      );
    }

    // ตรวจสอบซ้ำใน Memory
    const memDuplicate = (globals.aagCategories || []).some((c) => {
      const cComp = normalizeCompanyCode(c.companyCode || "ALL") || "ALL";
      return (
        normalizeCategoryKey(c.name) === normalizedName &&
        (cComp === "ALL" || companyCode === "ALL" || cComp === companyCode)
      );
    });
    if (memDuplicate) {
      return NextResponse.json(
        { error: `มีหมวดหมู่ "${rawName}" อยู่ในระบบแล้ว` },
        { status: 409 },
      );
    }

    // ตรวจสอบซ้ำและบันทึกลง MongoDB
    const now = new Date().toISOString();
    const newCategory: CategoryItem = {
      id: `cat-${randomUUID().slice(0, 8)}`,
      name: rawName,
      companyCode,
      isDefault: false,
      createdAt: now,
    };

    if (!demo) {
      try {
        const db = await database();
        const col = db.collection("categories");
        const existingDocs = await col
          .find({}, { projection: { name: 1, companyCode: 1 } })
          .toArray();
        const dbDuplicate = existingDocs.some((doc: any) => {
          const docComp = normalizeCompanyCode(doc.companyCode || "ALL") || "ALL";
          return (
            typeof doc.name === "string" &&
            normalizeCategoryKey(doc.name) === normalizedName &&
            (docComp === "ALL" ||
              companyCode === "ALL" ||
              docComp === companyCode)
          );
        });
        if (dbDuplicate) {
          return NextResponse.json(
            { error: `มีหมวดหมู่ "${rawName}" อยู่ในระบบแล้ว` },
            { status: 409 },
          );
        }
        await col.insertOne({
          ...newCategory,
          normalizedName,
          createdAt: new Date(now),
        });
      } catch (err) {
        console.warn("MongoDB insert category fallback:", err);
      }
    }

    if (!globals.aagCategories) globals.aagCategories = [];
    globals.aagCategories.push(newCategory);
    globals.aagCategoriesDbCache = null;

    return NextResponse.json(
      { ok: true, category: newCategory },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดในการสร้างหมวดหมู่",
      },
      { status: 500 },
    );
  }
}
