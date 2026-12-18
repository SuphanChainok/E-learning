import {
  type Course,
  type CourseData,
  type User,
  type PublicUser,
  type Progress,
  type ProgressUpdate,
  type UserReport,
  type DemoStore,
  type Attempt,
  type OtpRecord,
  type VideoProgress,
  type PdfProgress,
  type Role,
  type Company,
  type AvatarSource,
  normalizeAvatarSource,
  normalizeRole,
  normalizeCompanyCode,
  resolveCourseCompany,
  resolveCoursePassingScore,
  DEFAULT_BUILTIN_COURSE_IDS,
  getCourseSortTime,
  sortCoursesLatestFirst,
} from "./types.ts";
export { DEFAULT_BUILTIN_COURSE_IDS, getCourseSortTime, sortCoursesLatestFirst };
import { MongoClient, type UpdateFilter, type Filter } from "mongodb";
import { courses } from "./data.ts";
import { hashPassword, verifyPassword } from "./security.ts";
import { updateVideoProgress } from "./video-progress.ts";
import { updatePdfProgress } from "./pdf-progress.ts";
import { normalizeProgress } from "./course-progress.ts";
import {
  getDefaultPermissionsForRole,
  sanitizePermissions,
  type PermissionKey,
} from "./permissions.ts";
import { connectToDatabase, dbLastError } from "./mongodb.ts";
import { removeUserAvatarFiles } from "./avatar.ts";
export { dbLastError };
export let demo =
  process.env.DEMO_MODE === "true" ||
  (!process.env.MONGODB_URI && process.env.NODE_ENV !== "production");
export let fallbackMode = false;
const globals = globalThis;
let courseInitialization: Promise<void> | undefined;
let coreIndexesStarted = false;
const COURSES_CACHE_TTL_MS = 15_000;
let coursesCache: { data: Course[]; expiresAt: number } | null = null;
let inFlightCoursesFetch: Promise<Course[]> | null = null;

export function invalidateCoursesCache() {
  coursesCache = null;
  inFlightCoursesFetch = null;
}

let userUniqueIndexesEnsured = false;

export async function ensureUserUniqueIndexes(
  db: Awaited<ReturnType<typeof connectToDatabase>>,
) {
  if (userUniqueIndexesEnsured) return;
  const col = db.collection<User>("users");
  try {
    const indexes = await col.indexes().catch(() => []);
    for (const idx of indexes) {
      const keyFields = Object.keys(idx.key || {});
      const isSingleEmailIdx =
        keyFields.length === 1 && keyFields[0] === "email";
      const isSingleUsernameIdx =
        keyFields.length === 1 && keyFields[0] === "username";
      if (isSingleEmailIdx && (!idx.unique || !idx.sparse) && idx.name) {
        await col.dropIndex(idx.name).catch(() => {});
      }
      if (isSingleUsernameIdx && (!idx.unique || !idx.sparse) && idx.name) {
        await col.dropIndex(idx.name).catch(() => {});
      }
    }
    // ล้างเอกสารเดิมที่เก็บ email เป็น "" หรือ null ให้ไม่มีฟิลด์ เพื่อไม่ชน unique+sparse index
    await col
      .updateMany(
        { email: { $in: ["", null] as unknown as string[] } },
        { $unset: { email: "" } },
      )
      .catch(() => {});
    await col
      .updateMany(
        { username: { $in: ["", null] as unknown as string[] } },
        { $unset: { username: "" } },
      )
      .catch(() => {});

    await Promise.all([
      col.createIndex({ email: 1 }, { unique: true, sparse: true }),
      col.createIndex({ username: 1 }, { unique: true, sparse: true }),
    ]);
    userUniqueIndexesEnsured = true;
  } catch (err) {
    console.warn("[MongoDB] ensureUserUniqueIndexes warning:", err);
  }
}

function ensureCoreIndexesInBackground(db: Awaited<ReturnType<typeof connectToDatabase>>) {
  if (coreIndexesStarted) return;
  coreIndexesStarted = true;
  void Promise.allSettled([
    db.collection("users").createIndex({ id: 1 }),
    db.collection("users").createIndex({ azureId: 1 }, { sparse: true }),
    ensureUserUniqueIndexes(db),
    db.collection("progress").createIndex({ userId: 1, courseId: 1 }),
    db.collection("video_progress").createIndex({ userId: 1 }),
    db.collection("pdf_progress").createIndex({ userId: 1 }),
    db.collection("courses").createIndex({ company: 1 }),
  ]);
}
function isDatabaseUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return [
    "MongoNetworkError",
    "MongoServerSelectionError",
    "MongoNotConnectedError",
    "MongoTopologyClosedError",
  ].includes(error.name);
}
export function activateDemoFallback(error: unknown): boolean {
  if (!isDatabaseUnavailable(error)) return false;
  if (!fallbackMode) {
    console.warn(
      "AAG database unavailable; switched to temporary in-memory demo data:",
      error instanceof Error ? error.name : "Unknown",
    );
  }
  demo = true;
  fallbackMode = true;
  memory();
  return true;
}
export async function database() {
  try {
    const db = await connectToDatabase();
    ensureCoreIndexesInBackground(db);
    return db;
  } catch (e) {
    activateDemoFallback(e);
    throw e;
  }
}
export function memory(): DemoStore {
  if (!globals.aagDemo) {
    const envAdminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const envAdminPass = process.env.ADMIN_PASSWORD || "admin123456";
    const initialUsers: User[] = [
      {
        id: "demo-learner",
        name: "ผู้เรียน AAG+",
        email: "learner@aag.demo",
        password: hashPassword("Learn@12345"),
        role: "learner",
      },
      {
        id: "demo-admin",
        name: "ผู้ดูแล AAG+",
        email: "admin@aag.demo",
        password: hashPassword("Admin@12345"),
        role: "admin",
      },
    ];

    if (envAdminEmail && envAdminEmail !== "admin@aag.demo") {
      initialUsers.push({
        id: "admin-initial",
        name: "ผู้ดูแลระบบ AAG+",
        email: envAdminEmail,
        password: hashPassword(envAdminPass),
        role: "admin",
      });
    }

    globals.aagDemo = {
      courses: structuredClone(courses),
      users: initialUsers,
      progress: [],
      videoProgress: [],
      pdfProgress: [],
      attempts: [],
      otps: [],
      notifications: [],
    };
  }
  return globals.aagDemo;
}

const AGE_COURSE_COVERS = [
  "/images/courses/age-real-1.jpg",
  "/images/courses/age-real-2.jpg",
  "/images/courses/age-real-3.jpg",
  "/images/courses/age-real-4.jpg",
  "/images/courses/age-real-5.jpg",
  "/images/courses/age-real-6.jpg",
  "/images/courses/age-real-7.jpg",
  "/images/courses/age-real-8.jpg",
] as const;

const ABM_COURSE_COVERS = [
  "/images/courses/abm-real-1.jpg",
  "/images/courses/abm-real-2.jpg",
  "/images/courses/abm-real-3.jpg",
  "/images/courses/abm-real-4.jpg",
  "/images/courses/abm-real-5.jpg",
  "/images/courses/abm-real-6.jpg",
] as const;

const AAG_COURSE_COVERS = [
  "/images/courses/aag-real-1.jpg",
  "/images/courses/aag-real-2.jpg",
] as const;

const LEGACY_OR_DEFAULT_THUMBS = new Set([
  "",
  "/images/courses/fallback-age.jpg",
  "/images/courses/fallback-aag.jpg",
  "/images/courses/fallback-abm.jpg",
  "/images/courses/aag-zeekr.jpg",
  "/images/courses/aag-sales.jpg",
  "/images/courses/aag-ev-battery.jpg",
  "/images/courses/abm-biomass.jpg",
  "/images/courses/abm-qc.jpg",
  "/images/courses/age-safety.jpg",
  "/images/courses/age-logistics.jpg",
  "/images/courses/age-yard.jpg",
  "/images/courses/age-port.jpg",
  "/images/courses/age-marine.jpg",
  "/images/age-showroom-feature.jpg",
  "/images/age-showroom-login.jpg",
  "/images/age-team-banner.jpg",
  "/images/age-course-cover-default.jpg",
]);

function normalizeCompanyCourseCover(
  course: Course,
  counters: { AGE: number; ABM: number; "AAG+": number },
): Course {
  const company = resolveCourseCompany(course);
  const thumb = (course.thumbnail || "").trim();

  if (company === "AGE") {
    const idx = counters.AGE++;
    const shouldAssignAgePhoto =
      !thumb ||
      LEGACY_OR_DEFAULT_THUMBS.has(thumb) ||
      !AGE_COURSE_COVERS.includes(thumb as (typeof AGE_COURSE_COVERS)[number]);

    return {
      ...course,
      company,
      thumbnail: shouldAssignAgePhoto
        ? AGE_COURSE_COVERS[idx % AGE_COURSE_COVERS.length]
        : thumb,
    };
  }

  if (company === "ABM") {
    const idx = counters.ABM++;
    const shouldAssignAbmPhoto =
      !thumb ||
      LEGACY_OR_DEFAULT_THUMBS.has(thumb) ||
      !ABM_COURSE_COVERS.includes(thumb as (typeof ABM_COURSE_COVERS)[number]);

    return {
      ...course,
      company,
      thumbnail: shouldAssignAbmPhoto
        ? ABM_COURSE_COVERS[idx % ABM_COURSE_COVERS.length]
        : thumb,
    };
  }

  if (company === "AAG+") {
    const idx = counters["AAG+"]++;
    const shouldAssignAagPhoto =
      !thumb ||
      LEGACY_OR_DEFAULT_THUMBS.has(thumb) ||
      !AAG_COURSE_COVERS.includes(thumb as (typeof AAG_COURSE_COVERS)[number]);

    return {
      ...course,
      company,
      thumbnail: shouldAssignAagPhoto
        ? AAG_COURSE_COVERS[idx % AAG_COURSE_COVERS.length]
        : thumb,
    };
  }

  return { ...course, company };
}

export async function allCourses(filter?: { company?: string }): Promise<Course[]> {
  const targetComp = filter?.company ? normalizeCompanyCode(filter.company) : undefined;

  const mapAndFilter = (list: Course[]) => {
    const sorted = sortCoursesLatestFirst(
      list.map((c) => {
        const comp = resolveCourseCompany(c);
        return { ...c, company: comp, companyId: comp, companyCode: comp };
      }),
    );
    const counters = { AGE: 0, ABM: 0, "AAG+": 0 };
    const normalized = sorted.map((c) => normalizeCompanyCourseCover(c, counters));
    return targetComp
      ? normalized.filter(
        (c) =>
          normalizeCompanyCode(
            c.company || c.companyCode || c.companyId || resolveCourseCompany(c),
          ) === targetComp,
      )
      : normalized;
  };

  if (demo) return mapAndFilter(memory().courses);

  try {
    const now = Date.now();
    if (coursesCache && coursesCache.expiresAt > now) {
      return mapAndFilter(coursesCache.data);
    }

    if (!inFlightCoursesFetch) {
      inFlightCoursesFetch = (async () => {
        const collection = (await database()).collection<Course>("courses");
        courseInitialization ??= (async () => {
          await collection.createIndex({ id: 1 }, { unique: true });
          const totalCount = await collection.countDocuments();
          if (totalCount === 0) {
            for (const course of courses) {
              try {
                await collection.updateOne(
                  { id: course.id },
                  { $set: { ...course, company: resolveCourseCompany(course) } },
                  { upsert: true },
                );
              } catch (error) {
                if (
                  !(error instanceof Error) ||
                  !("code" in error) ||
                  error.code !== 11000
                )
                  throw error;
              }
            }
          } else {
            // ตรวจสอบว่ามีหลักสูตรของบริษัท AAG+ ในฐานข้อมูลหรือไม่ หากไม่มีให้เพิ่มหลักสูตรตั้งต้นของ AAG+
            const existingDocs = await collection
              .find({}, { projection: { id: 1, company: 1, companyId: 1 } })
              .toArray();
            const hasAagCourses = existingDocs.some(
              (doc) => resolveCourseCompany(doc) === "AAG+",
            );
            if (!hasAagCourses) {
              const aagDefaults = courses.filter(
                (c) => resolveCourseCompany(c) === "AAG+",
              );
              for (const course of aagDefaults) {
                await collection.updateOne(
                  { id: course.id },
                  { $setOnInsert: { ...course, company: "AAG+" } },
                  { upsert: true },
                );
              }
            }
          }
        })().catch((error: unknown) => {
          courseInitialization = undefined;
          throw error;
        });
        await courseInitialization;

        const docs = await collection
          .find({}, { projection: { _id: 0 } })
          .toArray();
        coursesCache = {
          data: docs,
          expiresAt: Date.now() + COURSES_CACHE_TTL_MS,
        };
        return docs;
      })().finally(() => {
        inFlightCoursesFetch = null;
      });
    }

    const docs = await inFlightCoursesFetch;
    return mapAndFilter(docs);
  } catch (error) {
    if (activateDemoFallback(error)) return mapAndFilter(memory().courses);
    throw error;
  }
}
export async function courseById(id: string) {
  return (await allCourses()).find((c) => c.id === id);
}
export function hasConfiguredPassword(
  user: Pick<User, "password"> & { passwordHash?: string | null },
): boolean {
  return [user.password, user.passwordHash].some(
    (value) => typeof value === "string" && value.trim().length > 0,
  );
}

function normalizeUserDoc(u: User | null | undefined): User | null | undefined {
  if (!u) return u;
  const hasPassword = hasConfiguredPassword(
    u as User & { passwordHash?: string | null },
  );
  const rawRole = u.role;
  const normalizedPermissions = Array.isArray(u.permissions)
    ? sanitizePermissions(u.permissions)
    : getDefaultPermissionsForRole(rawRole);
  const normalizedAllowedCompanies = Array.isArray(u.allowedCompanies)
    ? Array.from(
        new Set(
          u.allowedCompanies
            .map((c) => normalizeCompanyCode(c))
            .filter(Boolean),
        ),
      )
    : undefined;
  const normalizedUsername =
    typeof u.username === "string" && u.username.trim()
      ? u.username.trim().toLowerCase()
      : undefined;
  const normalizedEmail =
    typeof u.email === "string" && u.email.trim()
      ? u.email.trim()
      : typeof u.userPrincipalName === "string" && u.userPrincipalName.trim()
        ? u.userPrincipalName.trim()
        : undefined;
  return {
    ...u,
    id:
      u.id ||
      u.azureId ||
      normalizedUsername ||
      normalizedEmail ||
      "",
    ...(normalizedUsername ? { username: normalizedUsername } : {}),
    name:
      u.name ||
      u.displayName ||
      normalizedUsername ||
      normalizedEmail ||
      "ผู้ใช้งาน",
    ...(normalizedEmail ? { email: normalizedEmail } : { email: "" }),
    role: normalizeRole(u.role),
    permissions: normalizedPermissions,
    ...(normalizedAllowedCompanies !== undefined
      ? { allowedCompanies: normalizedAllowedCompanies }
      : {}),
    isPasswordSet:
      typeof u.isPasswordSet === "boolean" ? u.isPasswordSet : hasPassword,
    isActive: u.isActive !== false,
    avatarUrl: typeof u.avatarUrl === "string" ? u.avatarUrl.trim() : "",
    avatarSource: normalizeAvatarSource(u.avatarSource),
    ...(u.avatarSyncedAt ? { avatarSyncedAt: u.avatarSyncedAt } : {}),
  };
}
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
export async function userBy(
  field: "id" | "email" | "username",
  value: string,
): Promise<User | null | undefined> {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;
  if (demo) {
    return normalizeUserDoc(
      memory().users.find((u) => {
        const uUsername = String(u.username || "").trim().toLowerCase();
        const uEmail = String(u.email || "").trim().toLowerCase();
        const uUpn = String(u.userPrincipalName || "").trim().toLowerCase();
        const uMail = String((u as User & { mail?: string }).mail || "")
          .trim()
          .toLowerCase();
        if (field === "id") {
          return (
            u.id === value ||
            u.azureId === value ||
            (Boolean(uUsername) && uUsername === normalized) ||
            (Boolean(uEmail) && uEmail === normalized)
          );
        }
        if (field === "username") {
          return Boolean(uUsername) && uUsername === normalized;
        }
        return (
          (Boolean(uEmail) && uEmail === normalized) ||
          (Boolean(uUpn) && uUpn === normalized) ||
          (Boolean(uMail) && uMail === normalized)
        );
      }),
    );
  }
  try {
    const col = (await database()).collection<User>("users");
    // ค้นหาแบบ Exact Index Lookup ก่อน เพื่อหลีกเลี่ยง Full Collection Scan จาก $or + RegExp
    let doc = await col.findOne(
      field === "id"
        ? { id: value }
        : field === "username"
          ? { username: normalized }
          : { email: normalized },
      { projection: { _id: 0 } },
    );
    if (!doc) {
      const ciRegex = new RegExp(`^\\s*${escapeRegex(normalized)}\\s*$`, "i");
      const fallbackQuery =
        field === "id"
          ? {
              $or: [
                { azureId: value },
                { username: normalized },
                { username: ciRegex },
                { email: normalized },
                { email: ciRegex },
                { userPrincipalName: ciRegex },
              ],
            }
          : field === "username"
            ? { username: ciRegex }
            : {
                $or: [
                  { email: ciRegex },
                  { userPrincipalName: ciRegex },
                  { mail: ciRegex } as Record<string, unknown>,
                ],
              };
      doc = await col.findOne(fallbackQuery, { projection: { _id: 0 } });
    }
    const envAdminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const envAdminPass = process.env.ADMIN_PASSWORD;

    // Fallback when looking up by id ("demo-learner", "demo-admin", "admin-initial")
    if (
      !doc &&
      field === "id" &&
      (value === "demo-learner" || value === "demo-admin")
    ) {
      const targetDemoEmail =
        value === "demo-learner" ? "learner@aag.demo" : "admin@aag.demo";
      doc = await col.findOne(
        { email: targetDemoEmail },
        { projection: { _id: 0 } },
      );
    }

    if (
      !doc &&
      field === "id" &&
      value === "admin-initial" &&
      envAdminEmail
    ) {
      doc = await col.findOne(
        { email: envAdminEmail },
        { projection: { _id: 0 } },
      );
      if (!doc && envAdminPass) {
        const adminUser: User = {
          id: "admin-initial",
          name: "ผู้ดูแลระบบ AAG+",
          email: envAdminEmail,
          password: hashPassword(envAdminPass),
          role: "admin",
        };
        await col.updateOne(
          { email: envAdminEmail },
          { $setOnInsert: adminUser },
          { upsert: true },
        );
        doc = await col.findOne(
          { email: envAdminEmail },
          { projection: { _id: 0 } },
        );
      }
    }

    if (
      field === "email" &&
      (normalized === "learner@aag.demo" || normalized === "admin@aag.demo")
    ) {
      if (!doc) {
        const isLearner = normalized === "learner@aag.demo";
        const demoUser: User = {
          id: isLearner ? "demo-learner" : "demo-admin",
          name: isLearner ? "ผู้เรียน AAG+" : "ผู้ดูแล AAG+",
          email: normalized,
          password: hashPassword(isLearner ? "Learn@12345" : "Admin@12345"),
          role: isLearner ? "learner" : "admin",
          company: "AAG+",
          allowedCompanies: ["AAG+", "ABM", "AGE"],
        };
        await col.updateOne(
          { email: normalized },
          { $setOnInsert: demoUser },
          { upsert: true },
        );
        doc = await col.findOne({ email: normalized }, { projection: { _id: 0 } });
      }
    }

    if (
      field === "email" &&
      envAdminEmail &&
      normalized === envAdminEmail &&
      envAdminPass
    ) {
      if (!doc) {
        const adminUser: User = {
          id: "admin-initial",
          name: "ผู้ดูแลระบบ AAG+",
          email: normalized,
          password: hashPassword(envAdminPass),
          role: "admin",
        };
        await col.updateOne(
          { email: normalized },
          { $setOnInsert: adminUser },
          { upsert: true },
        );
        doc = await col.findOne({ email: normalized }, { projection: { _id: 0 } });
      } else if (!doc.password || doc.role !== "admin" || !verifyPassword(envAdminPass, doc.password)) {
        const updatedPass = hashPassword(envAdminPass);
        const ensuredId = doc.id || doc.azureId || "admin-initial";
        await col.updateOne(
          { email: normalized },
          {
            $set: {
              id: ensuredId,
              password: updatedPass,
              role: "admin",
            },
          },
        );
        doc.id = ensuredId;
        doc.password = updatedPass;
        doc.role = "admin";
      }
    }

    // หากเอกสารผู้ใช้ใน MongoDB ยังไม่มีฟิลด์ id ให้บันทึกฟิลด์ id ลงฐานข้อมูลเพื่อให้ Session คงอยู่ถาวร
    if (doc && !doc.id && doc.email) {
      const assignedId = doc.azureId || doc.email;
      doc.id = assignedId;
      await col
        .updateOne({ email: doc.email }, { $set: { id: assignedId } })
        .catch(() => { });
    }

    return normalizeUserDoc(doc);
  } catch (error) {
    if (activateDemoFallback(error))
      return normalizeUserDoc(
        memory().users.find((u) => {
          const uUsername = String(u.username || "").trim().toLowerCase();
          const uEmail = String(u.email || "").trim().toLowerCase();
          const uUpn = String(u.userPrincipalName || "").trim().toLowerCase();
          if (field === "id") return u.id === value || u.azureId === value;
          if (field === "username") return Boolean(uUsername) && uUsername === normalized;
          return (
            (Boolean(uEmail) && uEmail === normalized) ||
            (Boolean(uUpn) && uUpn === normalized)
          );
        }),
      );
    throw error;
  }
}

/**
 * ค้นหาผู้ใช้สำหรับการเข้าสู่ระบบ รองรับทั้ง User ID (username) และ อีเมล (email / userPrincipalName) แบบไม่สนตัวพิมพ์เล็ก-ใหญ่
 */
export async function findUserForLogin(
  identifierInput: string,
): Promise<User | null | undefined> {
  const normalized = identifierInput.trim().toLowerCase();
  if (!normalized) return null;

  if (demo) {
    return normalizeUserDoc(
      memory().users.find((u) => {
        const uUsername = String(u.username || "").trim().toLowerCase();
        const uEmail = String(u.email || "").trim().toLowerCase();
        const uUpn = String(u.userPrincipalName || "").trim().toLowerCase();
        const uMail = String((u as User & { mail?: string }).mail || "")
          .trim()
          .toLowerCase();
        return (
          (Boolean(uUsername) && uUsername === normalized) ||
          (Boolean(uEmail) && uEmail === normalized) ||
          (Boolean(uUpn) && uUpn === normalized) ||
          (Boolean(uMail) && uMail === normalized)
        );
      }),
    );
  }

  // ถ้าเป็นอีเมลตั้งต้น (demo / envAdmin) ให้ใช้ userBy("email", ...) เพื่อรองรับ auto-provision เดิม
  if (normalized.includes("@")) {
    const byEmail = await userBy("email", normalized);
    if (byEmail) return byEmail;
  }

  try {
    const col = (await database()).collection<User>("users");
    const ciRegex = new RegExp(`^\\s*${escapeRegex(normalized)}\\s*$`, "i");
    let doc = await col.findOne(
      {
        $or: [{ username: normalized }, { email: normalized }],
      },
      { projection: { _id: 0 } },
    );
    if (!doc) {
      doc = await col.findOne(
        {
          $or: [
            { username: ciRegex },
            { email: ciRegex },
            { userPrincipalName: ciRegex },
            { mail: ciRegex } as Record<string, unknown>,
          ],
        },
        { projection: { _id: 0 } },
      );
    }
    return normalizeUserDoc(doc);
  } catch (error) {
    if (activateDemoFallback(error)) {
      return normalizeUserDoc(
        memory().users.find((u) => {
          const uUsername = String(u.username || "").trim().toLowerCase();
          const uEmail = String(u.email || "").trim().toLowerCase();
          const uUpn = String(u.userPrincipalName || "").trim().toLowerCase();
          return (
            (Boolean(uUsername) && uUsername === normalized) ||
            (Boolean(uEmail) && uEmail === normalized) ||
            (Boolean(uUpn) && uUpn === normalized)
          );
        }),
      );
    }
    throw error;
  }
}
export function generateOtpCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}
let otpIndexCreated = false;
export async function createAndSaveOtp(
  emailInput: string,
): Promise<{ otp: string; expiresAt: Date; createdAt: Date }> {
  const email = emailInput.trim().toLowerCase();
  const otp = generateOtpCode();
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + 5 * 60 * 1000);

  if (demo) {
    const store = memory();
    store.otps = (store.otps ?? []).filter((item) => item.email !== email);
    store.otps.push({ email, otp, expiresAt, createdAt });
    return { otp, expiresAt, createdAt };
  }

  try {
    const db = await database();
    const otps = db.collection<OtpRecord>("otps");
    if (!otpIndexCreated) {
      await otps.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
      await otps.createIndex({ email: 1 });
      otpIndexCreated = true;
    }
    await otps.deleteMany({ email });
    await otps.insertOne({
      email,
      otp,
      expiresAt,
      createdAt,
    });
    return { otp, expiresAt, createdAt };
  } catch (error) {
    if (activateDemoFallback(error)) {
      const store = memory();
      store.otps = (store.otps ?? []).filter((item) => item.email !== email);
      store.otps.push({ email, otp, expiresAt, createdAt });
      return { otp, expiresAt, createdAt };
    }
    throw error;
  }
}

export async function createPasswordResetToken(
  emailInput: string,
): Promise<{ token: string; expiresAt: Date; user: User } | null> {
  const email = emailInput.trim().toLowerCase();
  const user = await userBy("email", email);
  if (!user) return null;

  const crypto = await import("node:crypto");
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 ชั่วโมง

  const applyMemoryReset = () => {
    const store = memory();
    const u = store.users.find(
      (item) =>
        String(item.email || "").trim().toLowerCase() === email ||
        String(item.userPrincipalName || "").trim().toLowerCase() === email ||
        item.id === user.id ||
        (user.azureId && item.azureId === user.azureId),
    );
    if (u) {
      u.resetToken = token;
      u.resetTokenExpiry = expiresAt;
      u.updatedAt = new Date();
    }
  };

  if (demo) {
    applyMemoryReset();
    return { token, expiresAt, user };
  }

  try {
    const db = await database();
    const emailRegex = new RegExp(`^\\s*${escapeRegex(email)}\\s*$`, "i");
    const orFilters: Record<string, unknown>[] = [
      { email: emailRegex },
      { userPrincipalName: emailRegex },
      { mail: emailRegex },
    ];
    if (user.id) orFilters.push({ id: user.id });
    if (user.azureId) orFilters.push({ azureId: user.azureId });

    const res = await db.collection("users").updateOne(
      { $or: orFilters },
      {
        $set: {
          resetToken: token,
          resetTokenExpiry: expiresAt,
          updatedAt: new Date(),
        },
      },
    );
    console.log(
      `[Auth][createPasswordResetToken] บันทึก resetToken สำหรับ userId="${user.id}" email="${user.email}" matchedCount=${res.matchedCount}`,
    );
    return { token, expiresAt, user };
  } catch (error) {
    if (activateDemoFallback(error)) {
      applyMemoryReset();
      return { token, expiresAt, user };
    }
    throw error;
  }
}

export type FirstTimeSetupTokenResult =
  | { ok: true; token: string; expiresAt: Date; user: User }
  | {
      ok: false;
      code: "NOT_FOUND" | "ALREADY_SET" | "INACTIVE";
      error: string;
    };

export async function createFirstTimeSetupToken(
  emailInput: string,
): Promise<FirstTimeSetupTokenResult> {
  const email = emailInput.trim().toLowerCase();
  const user = await userBy("email", email);
  if (!user) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "ไม่พบอีเมลนี้ในระบบ กรุณาติดต่อผู้ดูแลระบบ (IT/HR)",
    };
  }

  if (user.isActive === false) {
    return {
      ok: false,
      code: "INACTIVE",
      error:
        "บัญชีผู้ใช้งานนี้ถูกปิดการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ (IT/HR)",
    };
  }

  // ตรวจสอบจากฟิลด์รหัสผ่านจริง (password / passwordHash) เท่านั้น ไม่บล็อกบัญชี Azure
  const hasExistingPassword = hasConfiguredPassword(
    user as User & { passwordHash?: string | null },
  );
  if (hasExistingPassword) {
    return {
      ok: false,
      code: "ALREADY_SET",
      error: "บัญชีนี้ตั้งรหัสผ่านแล้ว กรุณาใช้เมนู 'ลืมรหัสผ่าน?'",
    };
  }

  const crypto = await import("node:crypto");
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // หมดอายุใน 30 นาที

  const applyMemoryUpdate = () => {
    const store = memory();
    const u = store.users.find(
      (item) =>
        String(item.email || "").trim().toLowerCase() === email ||
        String(item.userPrincipalName || "").trim().toLowerCase() === email ||
        item.id === user.id ||
        (user.azureId && item.azureId === user.azureId),
    );
    if (u) {
      u.setupPasswordToken = token;
      u.setupPasswordExpires = expiresAt;
      u.isPasswordSet = false;
      u.updatedAt = new Date();
    }
  };

  if (demo) {
    applyMemoryUpdate();
    return { ok: true, token, expiresAt, user };
  }

  try {
    const db = await database();
    const emailRegex = new RegExp(`^\\s*${escapeRegex(email)}\\s*$`, "i");
    const orFilters: Record<string, unknown>[] = [
      { email: emailRegex },
      { userPrincipalName: emailRegex },
      { mail: emailRegex },
    ];
    if (user.id) orFilters.push({ id: user.id });
    if (user.azureId) orFilters.push({ azureId: user.azureId });

    const res = await db.collection("users").updateOne(
      { $or: orFilters },
      {
        $set: {
          setupPasswordToken: token,
          setupPasswordExpires: expiresAt,
          isPasswordSet: false,
          updatedAt: new Date(),
        },
      },
    );
    console.log(
      `[Auth][createFirstTimeSetupToken] บันทึก setupPasswordToken สำหรับ userId="${user.id}" email="${user.email}" azureId="${user.azureId || "-"}" matchedCount=${res.matchedCount}`,
    );
    return { ok: true, token, expiresAt, user };
  } catch (error) {
    if (activateDemoFallback(error)) {
      applyMemoryUpdate();
      return { ok: true, token, expiresAt, user };
    }
    throw error;
  }
}

export async function resetUserPasswordWithToken(
  token: string,
  newPasswordPlain: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!token || !newPasswordPlain) {
    return { ok: false, error: "ข้อมูลไม่ครบถ้วน" };
  }
  if (newPasswordPlain.length < 6) {
    return { ok: false, error: "รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร" };
  }

  const now = new Date();
  const bcrypt = await import("bcryptjs");
  const hashedPassword = await bcrypt.hash(newPasswordPlain, 10);

  const matchesValidToken = (item: User) => {
    const validReset =
      item.resetToken === token &&
      item.resetTokenExpiry &&
      new Date(item.resetTokenExpiry).getTime() > now.getTime();
    const validSetup =
      item.setupPasswordToken === token &&
      item.setupPasswordExpires &&
      new Date(item.setupPasswordExpires).getTime() > now.getTime();
    return Boolean(validReset || validSetup);
  };

  if (demo) {
    const store = memory();
    const u = store.users.find(matchesValidToken);
    if (!u) {
      return {
        ok: false,
        error:
          "ลิงก์ตั้งรหัสผ่านไม่ถูกต้อง หรือหมดอายุแล้ว กรุณาส่งคำขอใหม่อีกครั้ง",
      };
    }
    u.password = hashedPassword;
    u.isPasswordSet = true;
    u.resetToken = null;
    u.resetTokenExpiry = null;
    u.setupPasswordToken = null;
    u.setupPasswordExpires = null;
    return { ok: true };
  }

  try {
    const db = await database();
    const user = await db.collection("users").findOne({
      $or: [
        { resetToken: token, resetTokenExpiry: { $gt: now } },
        { setupPasswordToken: token, setupPasswordExpires: { $gt: now } },
      ],
    });
    if (!user) {
      return {
        ok: false,
        error:
          "ลิงก์ตั้งรหัสผ่านไม่ถูกต้อง หรือหมดอายุแล้ว กรุณาส่งคำขอใหม่อีกครั้ง",
      };
    }
    await db.collection("users").updateOne(
      { _id: user._id },
      {
        $set: {
          password: hashedPassword,
          isPasswordSet: true,
          resetToken: null,
          resetTokenExpiry: null,
          setupPasswordToken: null,
          setupPasswordExpires: null,
          updatedAt: new Date(),
        },
      },
    );
    return { ok: true };
  } catch (error) {
    if (activateDemoFallback(error)) {
      const store = memory();
      const u = store.users.find(matchesValidToken);
      if (!u) {
        return {
          ok: false,
          error:
            "ลิงก์ตั้งรหัสผ่านไม่ถูกต้อง หรือหมดอายุแล้ว กรุณาส่งคำขอใหม่อีกครั้ง",
        };
      }
      u.password = hashedPassword;
      u.isPasswordSet = true;
      u.resetToken = null;
      u.resetTokenExpiry = null;
      u.setupPasswordToken = null;
      u.setupPasswordExpires = null;
      return { ok: true };
    }
    throw error;
  }
}
export async function verifyAndConsumeOtp(
  emailInput: string,
  otpInput: string,
): Promise<boolean> {
  const email = emailInput.trim().toLowerCase();
  const otp = otpInput.trim();
  const now = new Date();

  if (demo) {
    const store = memory();
    const list = store.otps ?? [];
    const match = list.find(
      (item) =>
        item.email === email &&
        item.otp === otp &&
        item.expiresAt.getTime() > now.getTime(),
    );
    if (!match) return false;
    store.otps = list.filter((item) => item.email !== email);
    return true;
  }

  try {
    const db = await database();
    const otps = db.collection<OtpRecord>("otps");
    const record = await otps.findOne({
      email,
      otp,
      expiresAt: { $gt: now },
    });
    if (!record) return false;
    await otps.deleteMany({ email });
    return true;
  } catch (error) {
    if (activateDemoFallback(error)) {
      const store = memory();
      const list = store.otps ?? [];
      const match = list.find(
        (item) =>
          item.email === email &&
          item.otp === otp &&
          item.expiresAt.getTime() > now.getTime(),
      );
      if (!match) return false;
      store.otps = list.filter((item) => item.email !== email);
      return true;
    }
    throw error;
  }
}
export async function syncMicrosoftLoginUser(profile: {
  id: string;
  displayName?: string | null;
  mail?: string | null;
  userPrincipalName?: string | null;
  jobTitle?: string | null;
  department?: string | null;
}): Promise<User> {
  const azureId = profile.id.trim();
  const email = (profile.mail || profile.userPrincipalName || "")
    .trim()
    .toLowerCase();
  if (!azureId || !email) {
    throw new Error("ไม่พบอีเมลหรือรหัสผู้ใช้จากบัญชี Microsoft 365");
  }
  const displayName = (
    profile.displayName ||
    profile.userPrincipalName ||
    email
  ).trim();
  const now = new Date();

  const normalizedUpn = (profile.userPrincipalName || email)
    .trim()
    .toLowerCase();

  if (demo) {
    let existing = memory().users.find(
      (u) =>
        String(u.email || "").trim().toLowerCase() === email ||
        String(u.userPrincipalName || "").trim().toLowerCase() === normalizedUpn ||
        u.azureId === azureId ||
        u.id === azureId,
    );
    if (existing) {
      existing.azureId = azureId;
      existing.displayName = displayName;
      existing.name = existing.name || displayName;
      existing.email = email;
      existing.userPrincipalName = normalizedUpn;
      existing.jobTitle = profile.jobTitle ?? null;
      existing.department = profile.department ?? null;
      existing.updatedAt = now;
      return normalizeUserDoc(existing)!;
    }
    const created: User = {
      id: azureId,
      azureId,
      name: displayName,
      displayName,
      email,
      userPrincipalName: normalizedUpn,
      jobTitle: profile.jobTitle ?? null,
      department: profile.department ?? null,
      password: null,
      isPasswordSet: false,
      avatarUrl: "",
      avatarSource: "none",
      role: "employee",
      createdAt: now,
      updatedAt: now,
    };
    memory().users.push(created);
    return created;
  }

  const db = await database();
  const col = db.collection<User>("users");
  const emailRegex = new RegExp(`^\\s*${escapeRegex(email)}\\s*$`, "i");
  const existing = await col.findOne(
    {
      $or: [
        { email: emailRegex },
        { userPrincipalName: emailRegex },
        { azureId },
        { id: azureId },
      ],
    },
    { projection: { _id: 0 } },
  );

  if (existing) {
    const resolvedId = existing.id || existing.azureId || azureId;
    const resolvedName = existing.name || displayName;
    await col.updateOne(
      {
        $or: [
          { email: emailRegex },
          { userPrincipalName: emailRegex },
          { azureId },
          { id: resolvedId },
        ],
      },
      {
        $set: {
          id: resolvedId,
          azureId,
          displayName,
          name: resolvedName,
          email,
          userPrincipalName: normalizedUpn,
          jobTitle: profile.jobTitle ?? existing.jobTitle ?? null,
          department: profile.department ?? existing.department ?? null,
          updatedAt: now,
        },
      },
    );
    return normalizeUserDoc({
      ...existing,
      id: resolvedId,
      azureId,
      displayName,
      name: resolvedName,
      email,
      userPrincipalName: normalizedUpn,
      jobTitle: profile.jobTitle ?? existing.jobTitle ?? null,
      department: profile.department ?? existing.department ?? null,
      updatedAt: now,
    })!;
  }

  await col.updateOne(
    { $or: [{ email: emailRegex }, { azureId }] },
    {
      $set: {
        azureId,
        displayName,
        name: displayName,
        email,
        userPrincipalName: normalizedUpn,
        jobTitle: profile.jobTitle ?? null,
        department: profile.department ?? null,
        updatedAt: now,
      },
      $setOnInsert: {
        id: azureId,
        role: "employee" as const,
        avatarUrl: "",
        avatarSource: "none" as const,
        createdAt: now,
      },
    },
    { upsert: true },
  );

  const upserted = await col.findOne(
    { $or: [{ email }, { azureId }] },
    { projection: { _id: 0 } },
  );
  if (!upserted) {
    throw new Error("ไม่สามารถบันทึกข้อมูลผู้ใช้ Microsoft 365 ลงฐานข้อมูลได้");
  }
  return normalizeUserDoc(upserted)!;
}
export async function addUser(user: User) {
  const cleanUsername =
    typeof user.username === "string" && user.username.trim()
      ? user.username.trim().toLowerCase()
      : undefined;
  const cleanEmail =
    typeof user.email === "string" && user.email.trim()
      ? user.email.trim().toLowerCase()
      : undefined;

  // เตรียมเอกสารที่จะบันทึก โดยห้ามใส่ฟิลด์ email/username ที่เป็น "" หรือ null เพื่อให้ sparse unique index ทำงานได้ถูกต้อง
  const docToInsert: User = {
    ...user,
    avatarUrl: typeof user.avatarUrl === "string" ? user.avatarUrl.trim() : "",
    avatarSource: normalizeAvatarSource(user.avatarSource),
  };
  if (cleanUsername) {
    docToInsert.username = cleanUsername;
  } else {
    delete docToInsert.username;
  }
  if (cleanEmail) {
    docToInsert.email = cleanEmail;
  } else {
    delete docToInsert.email;
  }

  if (demo) {
    if (cleanUsername && (await userBy("username", cleanUsername))) {
      throw Error("DuplicateUsername");
    }
    if (cleanEmail && (await userBy("email", cleanEmail))) {
      throw Error("DuplicateEmail");
    }
    memory().users.push(docToInsert);
  } else {
    const db = await database();
    await ensureUserUniqueIndexes(db);
    if (cleanUsername && (await userBy("username", cleanUsername))) {
      throw Error("DuplicateUsername");
    }
    if (cleanEmail && (await userBy("email", cleanEmail))) {
      throw Error("DuplicateEmail");
    }
    await db.collection<User>("users").insertOne(docToInsert);
  }
}
export async function updateUserAvatar(
  userId: string,
  avatarUrl: string,
  avatarSource: AvatarSource,
  avatarSyncedAt?: Date | null,
): Promise<User | null> {
  const cleanUrl = String(avatarUrl || "").trim();
  const normalizedSource = normalizeAvatarSource(avatarSource);
  const now = new Date();
  const hasSyncedAtArg = avatarSyncedAt !== undefined;

  if (demo) {
    const u = memory().users.find(
      (x) => x.id === userId || x.azureId === userId,
    );
    if (!u) return null;
    u.avatarUrl = cleanUrl;
    u.avatarSource = normalizedSource;
    if (hasSyncedAtArg) {
      u.avatarSyncedAt = avatarSyncedAt;
    }
    u.updatedAt = now;
    return normalizeUserDoc(u) ?? null;
  }

  try {
    const db = await database();
    const col = db.collection<User>("users");
    await col.updateOne(
      { $or: [{ id: userId }, { azureId: userId }] },
      {
        $set: {
          avatarUrl: cleanUrl,
          avatarSource: normalizedSource,
          ...(hasSyncedAtArg ? { avatarSyncedAt } : {}),
          updatedAt: now,
        },
      },
    );
    const updated = await col.findOne(
      { $or: [{ id: userId }, { azureId: userId }] },
      { projection: { _id: 0 } },
    );
    return normalizeUserDoc(updated) ?? null;
  } catch (error) {
    if (activateDemoFallback(error)) {
      const u = memory().users.find(
        (x) => x.id === userId || x.azureId === userId,
      );
      if (!u) return null;
      u.avatarUrl = cleanUrl;
      u.avatarSource = normalizedSource;
      if (hasSyncedAtArg) {
        u.avatarSyncedAt = avatarSyncedAt;
      }
      u.updatedAt = now;
      return normalizeUserDoc(u) ?? null;
    }
    throw error;
  }
}

/**
 * บันทึกผลการตรวจสอบ/ซิงค์รูปโปรไฟล์จาก Microsoft ลงฐานข้อมูล
 * - กรณีได้รูป (200 OK): อัปเดต avatarUrl, avatarSource="microsoft" และ avatarSyncedAt เฉพาะบัญชีที่ไม่ได้อัปโหลดเอง (avatarSource !== "custom")
 * - กรณีไม่มีรูป (404) หรือ Error: บันทึกเฉพาะ avatarSyncedAt เพื่อป้องกันการยิง API ซ้ำทุกครั้งที่เปิดหน้าเว็บ
 */
export async function updateUserAvatarSyncState(
  userId: string,
  patch: {
    avatarUrl?: string;
    avatarSource?: AvatarSource;
    avatarSyncedAt: Date;
  },
): Promise<User | null> {
  const now = new Date();
  const hasAvatarUpdate =
    typeof patch.avatarUrl === "string" && patch.avatarSource !== undefined;

  if (demo) {
    const u = memory().users.find(
      (x) => x.id === userId || x.azureId === userId,
    );
    if (!u) return null;
    if (hasAvatarUpdate && u.avatarSource !== "custom") {
      u.avatarUrl = patch.avatarUrl!.trim();
      u.avatarSource = normalizeAvatarSource(patch.avatarSource);
      u.updatedAt = now;
    }
    u.avatarSyncedAt = patch.avatarSyncedAt;
    return normalizeUserDoc(u) ?? null;
  }

  try {
    const db = await database();
    const col = db.collection<User>("users");
    if (hasAvatarUpdate) {
      await col.updateOne(
        {
          $or: [{ id: userId }, { azureId: userId }],
          avatarSource: { $ne: "custom" as const },
        },
        {
          $set: {
            avatarUrl: patch.avatarUrl!.trim(),
            avatarSource: normalizeAvatarSource(patch.avatarSource),
            avatarSyncedAt: patch.avatarSyncedAt,
            updatedAt: now,
          },
        },
      );
    } else {
      await col.updateOne(
        { $or: [{ id: userId }, { azureId: userId }] },
        {
          $set: {
            avatarSyncedAt: patch.avatarSyncedAt,
          },
        },
      );
    }
    const updated = await col.findOne(
      { $or: [{ id: userId }, { azureId: userId }] },
      { projection: { _id: 0 } },
    );
    return normalizeUserDoc(updated) ?? null;
  } catch (error) {
    if (activateDemoFallback(error)) {
      const u = memory().users.find(
        (x) => x.id === userId || x.azureId === userId,
      );
      if (!u) return null;
      if (hasAvatarUpdate && u.avatarSource !== "custom") {
        u.avatarUrl = patch.avatarUrl!.trim();
        u.avatarSource = normalizeAvatarSource(patch.avatarSource);
        u.updatedAt = now;
      }
      u.avatarSyncedAt = patch.avatarSyncedAt;
      return normalizeUserDoc(u) ?? null;
    }
    throw error;
  }
}

export async function updateUserRole(userId: string, role: Role) {
  if (demo) {
    const u = memory().users.find(
      (x) => x.id === userId || x.azureId === userId,
    );
    if (u) u.role = role;
  } else {
    try {
      const db = await database();
      await db
        .collection<User>("users")
        .updateOne(
          { $or: [{ id: userId }, { azureId: userId }] },
          { $set: { role } },
        );
    } catch (error) {
      if (!activateDemoFallback(error)) throw error;
      const u = memory().users.find(
        (x) => x.id === userId || x.azureId === userId,
      );
      if (u) u.role = role;
    }
  }
}
export async function updateUserCourses(
  userId: string,
  assignedCourses: string[],
) {
  if (demo) {
    const u = memory().users.find(
      (x) => x.id === userId || x.azureId === userId,
    );
    if (u) u.assignedCourses = assignedCourses;
  } else {
    try {
      const db = await database();
      await db
        .collection<User>("users")
        .updateOne(
          { $or: [{ id: userId }, { azureId: userId }] },
          { $set: { assignedCourses } },
        );
    } catch (error) {
      if (!activateDemoFallback(error)) throw error;
      const u = memory().users.find(
        (x) => x.id === userId || x.azureId === userId,
      );
      if (u) u.assignedCourses = assignedCourses;
    }
  }
}
export function sanitizeCompanyCodes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    const code = normalizeCompanyCode(String(item || ""));
    if (code && code !== "ALL") {
      unique.add(code);
    }
  }
  return Array.from(unique);
}

export function sanitizeAssignedCourses(raw: unknown): string[] {
  if (!Array.isArray(raw)) return ["all"];
  const cleaned = Array.from(
    new Set(raw.map((id) => String(id || "").trim()).filter(Boolean)),
  );
  if (cleaned.includes("all")) return ["all"];
  return cleaned;
}

export async function updateUserAccess(
  userId: string,
  patch: {
    permissions?: PermissionKey[];
    allowedCompanies?: string[];
    assignedCourses?: string[];
  },
): Promise<{
  ok: boolean;
  permissions?: PermissionKey[];
  allowedCompanies?: string[];
  assignedCourses?: string[];
}> {
  const hasPerms = Array.isArray(patch.permissions);
  const hasCompanies = Array.isArray(patch.allowedCompanies);
  const hasCourses = Array.isArray(patch.assignedCourses);
  const cleanPermissions = hasPerms
    ? sanitizePermissions(patch.permissions)
    : undefined;
  const cleanCompanies = hasCompanies
    ? sanitizeCompanyCodes(patch.allowedCompanies)
    : undefined;
  const cleanCourses = hasCourses
    ? sanitizeAssignedCourses(patch.assignedCourses)
    : undefined;

  if (!hasPerms && !hasCompanies && !hasCourses) {
    return { ok: false };
  }

  const applyMemory = () => {
    const u = memory().users.find(
      (x) => x.id === userId || x.azureId === userId || x.email === userId,
    );
    if (!u) return false;
    if (cleanPermissions !== undefined) u.permissions = cleanPermissions;
    if (cleanCompanies !== undefined) u.allowedCompanies = cleanCompanies;
    if (cleanCourses !== undefined) u.assignedCourses = cleanCourses;
    u.updatedAt = new Date().toISOString();
    return true;
  };

  if (demo) {
    return {
      ok: applyMemory(),
      ...(cleanPermissions !== undefined ? { permissions: cleanPermissions } : {}),
      ...(cleanCompanies !== undefined ? { allowedCompanies: cleanCompanies } : {}),
      ...(cleanCourses !== undefined ? { assignedCourses: cleanCourses } : {}),
    };
  }

  const updateFields: Record<string, unknown> = { updatedAt: new Date() };
  if (cleanPermissions !== undefined) updateFields.permissions = cleanPermissions;
  if (cleanCompanies !== undefined) updateFields.allowedCompanies = cleanCompanies;
  if (cleanCourses !== undefined) updateFields.assignedCourses = cleanCourses;

  try {
    const db = await database();
    const res = await db.collection<User>("users").updateOne(
      { $or: [{ id: userId }, { azureId: userId }, { email: userId }] },
      { $set: updateFields },
    );
    return {
      ok: res.matchedCount > 0,
      ...(cleanPermissions !== undefined ? { permissions: cleanPermissions } : {}),
      ...(cleanCompanies !== undefined ? { allowedCompanies: cleanCompanies } : {}),
      ...(cleanCourses !== undefined ? { assignedCourses: cleanCourses } : {}),
    };
  } catch (error) {
    if (activateDemoFallback(error)) {
      return {
        ok: applyMemory(),
        ...(cleanPermissions !== undefined ? { permissions: cleanPermissions } : {}),
        ...(cleanCompanies !== undefined ? { allowedCompanies: cleanCompanies } : {}),
        ...(cleanCourses !== undefined ? { assignedCourses: cleanCourses } : {}),
      };
    }
    throw error;
  }
}

export async function updateUsersAccessBulk(
  userIds: string[],
  patch: {
    permissions?: PermissionKey[];
    allowedCompanies?: string[];
    assignedCourses?: string[];
  },
): Promise<{
  ok: boolean;
  updatedCount: number;
  permissions?: PermissionKey[];
  allowedCompanies?: string[];
  assignedCourses?: string[];
}> {
  const uniqueIds = Array.from(
    new Set(userIds.map((id) => String(id || "").trim()).filter(Boolean)),
  );
  const hasPerms = Array.isArray(patch.permissions);
  const hasCompanies = Array.isArray(patch.allowedCompanies);
  const hasCourses = Array.isArray(patch.assignedCourses);
  const cleanPermissions = hasPerms
    ? sanitizePermissions(patch.permissions)
    : undefined;
  const cleanCompanies = hasCompanies
    ? sanitizeCompanyCodes(patch.allowedCompanies)
    : undefined;
  const cleanCourses = hasCourses
    ? sanitizeAssignedCourses(patch.assignedCourses)
    : undefined;

  if (uniqueIds.length === 0 || (!hasPerms && !hasCompanies && !hasCourses)) {
    return { ok: false, updatedCount: 0 };
  }

  const applyMemory = () => {
    const idSet = new Set(uniqueIds);
    let count = 0;
    const nowIso = new Date().toISOString();
    for (const u of memory().users) {
      if (
        idSet.has(u.id) ||
        (u.azureId && idSet.has(u.azureId)) ||
        (u.email && idSet.has(u.email))
      ) {
        if (cleanPermissions !== undefined) u.permissions = [...cleanPermissions];
        if (cleanCompanies !== undefined) u.allowedCompanies = [...cleanCompanies];
        if (cleanCourses !== undefined) u.assignedCourses = [...cleanCourses];
        u.updatedAt = nowIso;
        count++;
      }
    }
    return count;
  };

  if (demo) {
    const updatedCount = applyMemory();
    return {
      ok: updatedCount > 0,
      updatedCount,
      ...(cleanPermissions !== undefined ? { permissions: cleanPermissions } : {}),
      ...(cleanCompanies !== undefined ? { allowedCompanies: cleanCompanies } : {}),
      ...(cleanCourses !== undefined ? { assignedCourses: cleanCourses } : {}),
    };
  }

  const updateFields: Record<string, unknown> = { updatedAt: new Date() };
  if (cleanPermissions !== undefined) updateFields.permissions = cleanPermissions;
  if (cleanCompanies !== undefined) updateFields.allowedCompanies = cleanCompanies;
  if (cleanCourses !== undefined) updateFields.assignedCourses = cleanCourses;

  try {
    const db = await database();
    const res = await db.collection<User>("users").updateMany(
      {
        $or: [
          { id: { $in: uniqueIds } },
          { azureId: { $in: uniqueIds } },
          { email: { $in: uniqueIds } },
        ],
      },
      { $set: updateFields },
    );
    return {
      ok: res.matchedCount > 0,
      updatedCount: res.matchedCount,
      ...(cleanPermissions !== undefined ? { permissions: cleanPermissions } : {}),
      ...(cleanCompanies !== undefined ? { allowedCompanies: cleanCompanies } : {}),
      ...(cleanCourses !== undefined ? { assignedCourses: cleanCourses } : {}),
    };
  } catch (error) {
    if (activateDemoFallback(error)) {
      const updatedCount = applyMemory();
      return {
        ok: updatedCount > 0,
        updatedCount,
        ...(cleanPermissions !== undefined ? { permissions: cleanPermissions } : {}),
        ...(cleanCompanies !== undefined ? { allowedCompanies: cleanCompanies } : {}),
        ...(cleanCourses !== undefined ? { assignedCourses: cleanCourses } : {}),
      };
    }
    throw error;
  }
}

export async function updateUserPermissions(
  userId: string,
  permissions: PermissionKey[],
): Promise<{ ok: boolean; permissions: PermissionKey[] }> {
  const res = await updateUserAccess(userId, { permissions });
  return {
    ok: res.ok,
    permissions: res.permissions ?? sanitizePermissions(permissions),
  };
}

export async function updateUsersPermissionsBulk(
  userIds: string[],
  permissions: PermissionKey[],
): Promise<{ ok: boolean; updatedCount: number; permissions: PermissionKey[] }> {
  const res = await updateUsersAccessBulk(userIds, { permissions });
  return {
    ok: res.ok,
    updatedCount: res.updatedCount,
    permissions: res.permissions ?? sanitizePermissions(permissions),
  };
}

export const USER_DELETE_BLOCK_REASON =
  "มีประวัติการเข้าสู่ระบบหรือการเรียนในระบบแล้ว";

export const USER_DELETE_BLOCK_ERROR =
  "ไม่สามารถลบบัญชีนี้ได้ เนื่องจากผู้ใช้งานมีประวัติการเข้าสู่ระบบหรือการเรียนในระบบแล้ว";

export function evaluateUserDeletionEligibility(params: {
  targetUser: { id?: string; lastLoginAt?: Date | string | null };
  currentAdminId?: string | null;
  hasLearningHistory: boolean;
}): { canDelete: boolean; deleteBlockReason?: string } {
  const targetId = String(params.targetUser.id || "").trim();
  const adminId = String(params.currentAdminId || "").trim();
  if (adminId && targetId && targetId === adminId) {
    return {
      canDelete: false,
      deleteBlockReason: "ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้",
    };
  }
  const hasLoggedIn = Boolean(params.targetUser.lastLoginAt);
  if (hasLoggedIn || params.hasLearningHistory) {
    return {
      canDelete: false,
      deleteBlockReason: USER_DELETE_BLOCK_REASON,
    };
  }
  return { canDelete: true };
}

const EXTRA_LEARNING_HISTORY_COLLECTIONS = [
  "enrollments",
  "lessonProgress",
  "lesson_progress",
  "quizAttempts",
  "quiz_attempts",
  "quizResults",
  "quiz_results",
  "certificates",
] as const;

/**
 * ตรวจสอบประวัติการเรียน/สอบ/ใบประกาศฯ แบบ Global ทุกบริษัท (ไม่กรอง companyId)
 */
export async function hasUserLearningHistory(
  userOrId: string | { id?: string; azureId?: string | null },
): Promise<boolean> {
  const candidateIds = Array.from(
    new Set(
      (typeof userOrId === "string"
        ? [userOrId]
        : [userOrId.id || "", userOrId.azureId || ""]
      )
        .map((v) => String(v || "").trim())
        .filter(Boolean),
    ),
  );
  if (candidateIds.length === 0) return false;

  const checkInMemory = () => {
    const store = memory();
    const idSet = new Set(candidateIds);
    if (store.progress.some((p) => idSet.has(p.userId))) return true;
    if (store.videoProgress.some((v) => idSet.has(v.userId))) return true;
    if ((store.pdfProgress ?? []).some((p) => idSet.has(p.userId))) return true;
    return false;
  };

  if (demo) {
    return checkInMemory();
  }

  try {
    const db = await database();
    const query = { userId: { $in: candidateIds } };
    const checks = await Promise.all([
      db.collection("progress").findOne(query, { projection: { _id: 1 } }),
      db
        .collection("video_progress")
        .findOne(query, { projection: { _id: 1 } }),
      db.collection("pdf_progress").findOne(query, { projection: { _id: 1 } }),
      ...EXTRA_LEARNING_HISTORY_COLLECTIONS.map((colName) =>
        db
          .collection(colName)
          .findOne(query, { projection: { _id: 1 } })
          .catch(() => null),
      ),
    ]);
    return checks.some(Boolean);
  } catch (error) {
    if (!activateDemoFallback(error)) throw error;
    return checkInMemory();
  }
}

export async function deleteUser(
  userId: string,
  avatarUrl?: string | null,
) {
  await removeUserAvatarFiles(userId, "all", avatarUrl).catch(() => {});
  if (demo) {
    const store = memory();
    store.users = store.users.filter(
      (x) => x.id !== userId && x.azureId !== userId && x.email !== userId,
    );
    store.progress = store.progress.filter((p) => p.userId !== userId);
    store.videoProgress = store.videoProgress.filter(
      (v) => v.userId !== userId,
    );
    if (store.pdfProgress) {
      store.pdfProgress = store.pdfProgress.filter((p) => p.userId !== userId);
    }
  } else {
    try {
      const db = await database();
      await Promise.all([
        db.collection<User>("users").deleteOne({
          $or: [{ id: userId }, { azureId: userId }, { email: userId }],
        }),
        db.collection<Progress>("progress").deleteMany({ userId }),
        db.collection<VideoProgress>("video_progress").deleteMany({ userId }),
        db.collection<PdfProgress>("pdf_progress").deleteMany({ userId }),
      ]);
    } catch (error) {
      if (!activateDemoFallback(error)) throw error;
      const store = memory();
      store.users = store.users.filter(
        (x) => x.id !== userId && x.azureId !== userId && x.email !== userId,
      );
      store.progress = store.progress.filter((p) => p.userId !== userId);
      store.videoProgress = store.videoProgress.filter(
        (v) => v.userId !== userId,
      );
      if (store.pdfProgress) {
        store.pdfProgress = store.pdfProgress.filter(
          (p) => p.userId !== userId,
        );
      }
    }
  }
}
export async function getProgress(userId: string): Promise<Progress[]> {
  let progress: Progress[];
  let videos: VideoProgress[];
  let pdfs: PdfProgress[];
  if (demo) {
    progress = memory().progress.filter((p) => p.userId === userId);
    videos = memory().videoProgress.filter((p) => p.userId === userId);
    pdfs = (memory().pdfProgress ?? []).filter((p) => p.userId === userId);
  } else {
    try {
      const db = await database();
      [progress, videos, pdfs] = await Promise.all([
        db
          .collection<Progress>("progress")
          .find({ userId }, { projection: { _id: 0 } })
          .toArray(),
        db
          .collection<VideoProgress>("video_progress")
          .find({ userId }, { projection: { _id: 0 } })
          .toArray(),
        db
          .collection<PdfProgress>("pdf_progress")
          .find({ userId }, { projection: { _id: 0 } })
          .toArray(),
      ]);
    } catch (error) {
      if (!activateDemoFallback(error)) throw error;
      progress = memory().progress.filter((p) => p.userId === userId);
      videos = memory().videoProgress.filter((p) => p.userId === userId);
      pdfs = (memory().pdfProgress ?? []).filter((p) => p.userId === userId);
    }
  }
  if (progress.length === 0) return [];
  const courses = await allCourses();
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  return progress.map((item) => {
    const hydrated = {
      ...item,
      videoProgress: videos.filter((video) => video.courseId === item.courseId),
      pdfProgress: pdfs.filter((pdf) => pdf.courseId === item.courseId),
    };
    const course = courseMap.get(item.courseId);
    return course ? normalizeProgress(course, hydrated) : hydrated;
  });
}
export async function savePdfProgress(
  userId: string,
  courseId: string,
  lessonId: string,
  completedPages: number[],
  lastPage: number,
  totalPages: number,
): Promise<PdfProgress> {
  if (demo) {
    const store = memory();
    if (!store.pdfProgress) store.pdfProgress = [];
    const records = store.pdfProgress;
    const index = records.findIndex(
      (item) =>
        item.userId === userId &&
        item.courseId === courseId &&
        item.lessonId === lessonId,
    );
    const result = updatePdfProgress(
      records[index],
      completedPages,
      lastPage,
      totalPages,
      userId,
      courseId,
      lessonId,
    );
    if (index >= 0) records[index] = result;
    else records.push(result);
    await saveProgress(userId, courseId, result.completed ? { lessonId } : {});
    return result;
  }

  const collection = (await database()).collection<PdfProgress>("pdf_progress");
  await collection.createIndex(
    { userId: 1, courseId: 1, lessonId: 1 },
    { unique: true },
  );
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await collection.findOne(
      { userId, courseId, lessonId },
      { projection: { _id: 0 } },
    );
    const result = updatePdfProgress(
      existing ?? undefined,
      completedPages,
      lastPage,
      totalPages,
      userId,
      courseId,
      lessonId,
    );
    if (!existing) {
      try {
        await collection.insertOne(result);
      } catch (error) {
        if (
          !(error instanceof Error) ||
          !("code" in error) ||
          error.code !== 11000
        )
          throw error;
        continue;
      }
    } else {
      const { revision: _previousRevision, ...fields } = result;
      const updated = await collection.updateOne(
        { userId, courseId, lessonId, revision: existing.revision },
        { $set: fields, $inc: { revision: 1 } },
      );
      if (!updated.modifiedCount) continue;
    }
    await saveProgress(userId, courseId, result.completed ? { lessonId } : {});
    return result;
  }
  throw new Error("ไม่สามารถบันทึกความคืบหน้าการอ่านเอกสารได้ กรุณาลองอีกครั้ง");
}
export async function saveVideoProgress(
  userId: string,
  courseId: string,
  lessonId: string,
  currentTime: number,
  durationSeconds: number,
): Promise<VideoProgress> {
  if (demo) {
    const records = memory().videoProgress;
    const index = records.findIndex(
      (item) =>
        item.userId === userId &&
        item.courseId === courseId &&
        item.lessonId === lessonId,
    );
    const result = updateVideoProgress(
      records[index],
      currentTime,
      durationSeconds,
      userId,
      courseId,
      lessonId,
    );
    if (index >= 0) records[index] = result;
    else records.push(result);
    await saveProgress(userId, courseId, result.completed ? { lessonId } : {});
    return result;
  }

  const collection = (await database()).collection<VideoProgress>(
    "video_progress",
  );
  await collection.createIndex(
    { userId: 1, courseId: 1, lessonId: 1 },
    { unique: true },
  );
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await collection.findOne(
      { userId, courseId, lessonId },
      { projection: { _id: 0 } },
    );
    const result = updateVideoProgress(
      existing ?? undefined,
      currentTime,
      durationSeconds,
      userId,
      courseId,
      lessonId,
    );
    if (!existing) {
      try {
        await collection.insertOne(result);
      } catch (error) {
        if (
          !(error instanceof Error) ||
          !("code" in error) ||
          error.code !== 11000
        )
          throw error;
        continue;
      }
    } else {
      const { revision: _previousRevision, ...fields } = result;
      const updated = await collection.updateOne(
        { userId, courseId, lessonId, revision: existing.revision },
        { $set: fields, $inc: { revision: 1 } },
      );
      if (!updated.modifiedCount) continue;
    }
    await saveProgress(userId, courseId, result.completed ? { lessonId } : {});
    return result;
  }
  throw new Error("ไม่สามารถบันทึกความคืบหน้าวิดีโอได้ กรุณาลองอีกครั้ง");
}
export async function getCompanySignatoryDefaults(
  companyCode?: string | null,
): Promise<{
  certificateSignatoryName?: string;
  certificateSignatoryTitle?: string;
  certificateSignatureUrl?: string;
}> {
  const code = normalizeCompanyCode(companyCode || "");
  if (!code) return {};

  const memCompanies = (
    globalThis as unknown as {
      aagCompanies?: Array<{
        id?: string;
        certificateSignatoryName?: string;
        certificateSignatoryTitle?: string;
        certificateSignatureUrl?: string;
      }>;
    }
  ).aagCompanies;

  if (!demo) {
    try {
      const db = await database();
      const doc = await db.collection("companies").findOne(
        { id: code },
        {
          projection: {
            certificateSignatoryName: 1,
            certificateSignatoryTitle: 1,
            certificateSignatureUrl: 1,
          },
        },
      );
      if (doc) {
        return {
          certificateSignatoryName:
            typeof doc.certificateSignatoryName === "string"
              ? doc.certificateSignatoryName.trim()
              : undefined,
          certificateSignatoryTitle:
            typeof doc.certificateSignatoryTitle === "string"
              ? doc.certificateSignatoryTitle.trim()
              : undefined,
          certificateSignatureUrl:
            typeof doc.certificateSignatureUrl === "string"
              ? doc.certificateSignatureUrl.trim()
              : undefined,
        };
      }
    } catch {
      // fallback to memory
    }
  }

  const found = memCompanies?.find((c) => normalizeCompanyCode(c.id) === code);
  return {
    certificateSignatoryName: found?.certificateSignatoryName?.trim() || undefined,
    certificateSignatoryTitle:
      found?.certificateSignatoryTitle?.trim() || undefined,
    certificateSignatureUrl: found?.certificateSignatureUrl?.trim() || undefined,
  };
}

export async function saveProgress(
  userId: string,
  courseId: string,
  update: ProgressUpdate,
) {
  const hasSnapshotUpdate = Boolean(
    update.passed &&
      (update.certificateSnapshot ||
        update.includeCertificateSignatory !== undefined ||
        update.signatoryName !== undefined ||
        update.signatoryTitle !== undefined ||
        update.signatureUrl !== undefined),
  );

  if (demo) {
    let p = memory().progress.find(
      (p) => p.userId === userId && p.courseId === courseId,
    );
    if (!p) {
      p = { userId, courseId, completed: [] };
      memory().progress.push(p);
    }
    if (update.lessonId && !p.completed.includes(update.lessonId))
      p.completed.push(update.lessonId);
    if (update.passed) {
      p.passed = true;
      p.completedAt ??= new Date().toISOString();
      // บันทึก Snapshot ผู้รับรองเฉพาะครั้งแรกที่ออกใบประกาศฯ (ห้ามเขียนทับใบประกาศฯ เก่า)
      if (hasSnapshotUpdate && !p.certificateSnapshot) {
        const snap = update.certificateSnapshot ?? {
          includeCertificateSignatory: Boolean(
            update.includeCertificateSignatory,
          ),
          signatoryName: update.signatoryName || "",
          signatoryTitle: update.signatoryTitle || "",
          signatureUrl: update.signatureUrl || "",
          issuedAt: p.completedAt,
        };
        p.certificateSnapshot = snap;
        p.includeCertificateSignatory = Boolean(
          snap.includeCertificateSignatory,
        );
        p.signatoryName = snap.signatoryName || "";
        p.signatoryTitle = snap.signatoryTitle || "";
        p.signatureUrl = snap.signatureUrl || "";
      }
    }
    if (typeof update.quizScore === "number") p.quizScore = update.quizScore;
    if (typeof update.quizTotal === "number") p.quizTotal = update.quizTotal;
    return;
  }
  const db = await database();
  await db
    .collection<Progress>("progress")
    .createIndex({ userId: 1, courseId: 1 }, { unique: true });

  const existing = update.passed
    ? await db
        .collection<Progress>("progress")
        .findOne(
          { userId, courseId },
          { projection: { completedAt: 1, certificateSnapshot: 1 } },
        )
    : null;

  const nowIso = new Date().toISOString();
  const fields: Partial<Progress> = { updatedAt: nowIso };
  if (update.passed) {
    fields.passed = true;
    fields.completedAt = existing?.completedAt || nowIso;
    if (hasSnapshotUpdate && !existing?.certificateSnapshot) {
      const snap = update.certificateSnapshot ?? {
        includeCertificateSignatory: Boolean(
          update.includeCertificateSignatory,
        ),
        signatoryName: update.signatoryName || "",
        signatoryTitle: update.signatoryTitle || "",
        signatureUrl: update.signatureUrl || "",
        issuedAt: fields.completedAt,
      };
      fields.certificateSnapshot = snap;
      fields.includeCertificateSignatory = Boolean(
        snap.includeCertificateSignatory,
      );
      fields.signatoryName = snap.signatoryName || "";
      fields.signatoryTitle = snap.signatoryTitle || "";
      fields.signatureUrl = snap.signatureUrl || "";
    }
  }
  if (typeof update.quizScore === "number") fields.quizScore = update.quizScore;
  if (typeof update.quizTotal === "number") fields.quizTotal = update.quizTotal;
  const changes: UpdateFilter<Progress> = {
    $set: fields,
    $setOnInsert: update.lessonId
      ? { userId, courseId }
      : { userId, courseId, completed: [] },
  };
  if (update.lessonId) changes.$addToSet = { completed: update.lessonId };
  await db
    .collection<Progress>("progress")
    .updateOne({ userId, courseId }, changes, { upsert: true });
}
export async function mutateCourse(
  id: string,
  data: CourseData | null,
  remove = false,
): Promise<void> {
  invalidateCoursesCache();
  if (remove) {
    if (demo) {
      const list = memory().courses;
      const index = list.findIndex((course) => course.id === id);
      if (index >= 0) list.splice(index, 1);
    } else
      await (await database()).collection<Course>("courses").deleteOne({ id });
    return;
  }
  if (!data) throw new Error("Course data required");
  const now = new Date().toISOString();
  const course: Course = {
    ...data,
    id,
    passingScore: resolveCoursePassingScore(data),
    createdAt: data.createdAt || now,
    updatedAt: now,
  };
  if (demo) {
    const list = memory().courses;
    const index = list.findIndex((item) => item.id === id);
    if (index >= 0) list[index] = course;
    else list.unshift(course);
  } else
    await (
      await database()
    )
      .collection<Course>("courses")
      .replaceOne({ id }, course, { upsert: true });
}
export async function report(): Promise<UserReport[]> {
  let users: User[];
  let progress: Progress[];
  let videos: VideoProgress[];
  let pdfs: PdfProgress[];
  let extraHistoryUserIds: string[] = [];
  if (demo) {
    const mem = memory();
    users = mem.users;
    progress = mem.progress;
    videos = mem.videoProgress;
    pdfs = mem.pdfProgress ?? [];
  } else {
    try {
      const db = await database();
      const [uDocs, pDocs, vDocs, pdfDocs, ...extraDistinctLists] =
        await Promise.all([
          db
            .collection<User>("users")
            .find({}, { projection: { _id: 0 } })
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
          ...EXTRA_LEARNING_HISTORY_COLLECTIONS.map((colName) =>
            db
              .collection(colName)
              .distinct("userId")
              .catch(() => [] as unknown[]),
          ),
        ]);
      users = uDocs;
      progress = pDocs;
      videos = vDocs;
      pdfs = pdfDocs;
      extraHistoryUserIds = extraDistinctLists
        .flat()
        .map((val) => String(val || "").trim())
        .filter(Boolean);
    } catch (error) {
      if (!activateDemoFallback(error)) throw error;
      const mem = memory();
      users = mem.users;
      progress = mem.progress;
      videos = mem.videoProgress;
      pdfs = mem.pdfProgress ?? [];
    }
  }
  const learningHistoryUserIds = new Set<string>(extraHistoryUserIds);
  for (const p of progress) {
    if (p.userId) learningHistoryUserIds.add(p.userId);
  }
  for (const v of videos) {
    if (v.userId) learningHistoryUserIds.add(v.userId);
  }
  for (const pdf of pdfs) {
    if (pdf.userId) learningHistoryUserIds.add(pdf.userId);
  }
  const courses = await allCourses();
  return users.map((rawUser) => {
    const {
      password: rawPassword,
      passwordHash: rawPasswordHash,
      ...u
    } = rawUser as User & { passwordHash?: string | null };
    const hasPassword = hasConfiguredPassword({
      password: rawPassword,
      passwordHash: rawPasswordHash,
    });
    const uid = u.id || u.azureId || u.username || "";
    const uname =
      u.name ||
      u.displayName ||
      u.username ||
      u.userPrincipalName ||
      "ผู้ใช้งาน";
    const uemail = u.email || u.userPrincipalName || "";
    const uUsername =
      typeof u.username === "string" && u.username.trim()
        ? u.username.trim().toLowerCase()
        : undefined;
    const hasLearningHistory =
      learningHistoryUserIds.has(uid) ||
      Boolean(u.azureId && learningHistoryUserIds.has(u.azureId));
    const normalizedLastLoginAt = (() => {
      if (!u.lastLoginAt) return null;
      const d = u.lastLoginAt instanceof Date ? u.lastLoginAt : new Date(u.lastLoginAt);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    })();
    const eligibility = evaluateUserDeletionEligibility({
      targetUser: { id: uid, lastLoginAt: normalizedLastLoginAt },
      hasLearningHistory,
    });
    return {
      ...u,
      id: uid,
      ...(uUsername ? { username: uUsername } : {}),
      name: uname,
      email: uemail,
      role: normalizeRole(u.role),
      hasPassword,
      hasLearningHistory,
      lastLoginAt: normalizedLastLoginAt,
      canDelete: eligibility.canDelete,
      ...(eligibility.deleteBlockReason
        ? { deleteBlockReason: eligibility.deleteBlockReason }
        : {}),
      isActive: u.isActive !== false,
      avatarUrl: typeof u.avatarUrl === "string" ? u.avatarUrl.trim() : "",
      avatarSource: normalizeAvatarSource(u.avatarSource),
      ...(u.avatarSyncedAt ? { avatarSyncedAt: u.avatarSyncedAt } : {}),
      progress: progress
        .filter(
          (p) => p.userId === uid || (u.azureId && p.userId === u.azureId),
        )
        .map((item) => {
          const hydrated = {
            ...item,
            videoProgress: videos.filter(
              (video) =>
                (video.userId === uid ||
                  (u.azureId && video.userId === u.azureId)) &&
                video.courseId === item.courseId,
            ),
            pdfProgress: pdfs.filter(
              (pdf) =>
                (pdf.userId === uid ||
                  (u.azureId && pdf.userId === u.azureId)) &&
                pdf.courseId === item.courseId,
            ),
          };
          const course = courses.find((c) => c.id === item.courseId);
          return course ? normalizeProgress(course, hydrated) : hydrated;
        }),
    };
  });
}
export interface CompanyOptionSummary {
  id: string;
  name: string;
  shortName: string;
  badge: string;
  themeColor?: string;
}

const DEFAULT_COMPANY_OPTIONS: CompanyOptionSummary[] = [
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

export async function loadAllCompanyOptions(): Promise<CompanyOptionSummary[]> {
  const byId = new Map<string, CompanyOptionSummary>();
  for (const c of DEFAULT_COMPANY_OPTIONS) {
    byId.set(c.id, c);
  }

  const globalsCompanies = globalThis as unknown as {
    aagCompanies?: Array<{
      id: string;
      name?: string;
      shortName?: string;
      badge?: string;
      themeColor?: string;
    }>;
  };
  if (Array.isArray(globalsCompanies.aagCompanies)) {
    for (const c of globalsCompanies.aagCompanies) {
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

export async function getUserProgressByIds(
  userIds: string[],
): Promise<Progress[]> {
  const uniqueIds = Array.from(
    new Set(userIds.map((id) => String(id || "").trim()).filter(Boolean)),
  );
  if (uniqueIds.length === 0) return [];

  let progress: Progress[];
  let videos: VideoProgress[];
  let pdfs: PdfProgress[];

  if (demo) {
    const idSet = new Set(uniqueIds);
    progress = memory().progress.filter((p) => idSet.has(p.userId));
    videos = memory().videoProgress.filter((v) => idSet.has(v.userId));
    pdfs = (memory().pdfProgress ?? []).filter((p) => idSet.has(p.userId));
  } else {
    try {
      const db = await database();
      [progress, videos, pdfs] = await Promise.all([
        db
          .collection<Progress>("progress")
          .find({ userId: { $in: uniqueIds } }, { projection: { _id: 0 } })
          .toArray(),
        db
          .collection<VideoProgress>("video_progress")
          .find({ userId: { $in: uniqueIds } }, { projection: { _id: 0 } })
          .toArray(),
        db
          .collection<PdfProgress>("pdf_progress")
          .find({ userId: { $in: uniqueIds } }, { projection: { _id: 0 } })
          .toArray(),
      ]);
    } catch (error) {
      if (!activateDemoFallback(error)) throw error;
      const idSet = new Set(uniqueIds);
      progress = memory().progress.filter((p) => idSet.has(p.userId));
      videos = memory().videoProgress.filter((v) => idSet.has(v.userId));
      pdfs = (memory().pdfProgress ?? []).filter((p) => idSet.has(p.userId));
    }
  }

  if (progress.length === 0) return [];

  const courses = await allCourses();
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const byCourseId = new Map<string, Progress>();

  for (const item of progress) {
    const hydrated: Progress = {
      ...item,
      videoProgress: videos.filter((video) => video.courseId === item.courseId),
      pdfProgress: pdfs.filter((pdf) => pdf.courseId === item.courseId),
    };
    const course = courseMap.get(item.courseId);
    const normalized = course ? normalizeProgress(course, hydrated) : hydrated;
    const prev = byCourseId.get(item.courseId);
    if (!prev || (!prev.passed && normalized.passed)) {
      byCourseId.set(item.courseId, normalized);
    }
  }

  return Array.from(byCourseId.values());
}

export interface AdminUserSettingsPatch {
  name?: string;
  employeeId?: string | null;
  phone?: string | null;
  branch?: string | null;
  managerEmail?: string | null;
  adminNote?: string | null;
  lastEmailSentAt?: Date | null;
  jobTitle?: string | null;
  department?: string | null;
  isActive?: boolean;
  role?: Role;
  company?: string;
  companyId?: string;
  allowedCompanies?: string[];
  assignedCourses?: string[];
  permissions?: PermissionKey[];
  passwordHashBcrypt?: string;
  clearPassword?: boolean;
}

export async function updateAdminUserSettings(
  targetId: string,
  patch: AdminUserSettingsPatch,
): Promise<{ ok: boolean; user?: User | null }> {
  const existing = await userBy("id", targetId);
  if (!existing) {
    return { ok: false };
  }

  const now = new Date();
  const applyMemory = () => {
    const target = memory().users.find(
      (u) =>
        u.id === targetId ||
        u.id === existing.id ||
        (existing.azureId && u.azureId === existing.azureId) ||
        (existing.username &&
          String(u.username || "").trim().toLowerCase() ===
            existing.username.toLowerCase()) ||
        (existing.email &&
          String(u.email || "").trim().toLowerCase() ===
            existing.email.toLowerCase()),
    ) as (User & { passwordHash?: string | null }) | undefined;
    if (!target) return null;

    if (patch.name !== undefined) target.name = patch.name;
    if (patch.employeeId !== undefined) {
      target.employeeId = patch.employeeId;
      target.empId = patch.employeeId;
    }
    if (patch.phone !== undefined) target.phone = patch.phone;
    if (patch.branch !== undefined) target.branch = patch.branch;
    if (patch.managerEmail !== undefined) {
      target.managerEmail = patch.managerEmail;
    }
    if (patch.adminNote !== undefined) target.adminNote = patch.adminNote;
    if (patch.lastEmailSentAt !== undefined) {
      target.lastEmailSentAt = patch.lastEmailSentAt;
    }
    if (patch.jobTitle !== undefined) target.jobTitle = patch.jobTitle;
    if (patch.department !== undefined) target.department = patch.department;
    if (patch.isActive !== undefined) target.isActive = patch.isActive;
    if (patch.role !== undefined) target.role = normalizeRole(patch.role);
    if (patch.company !== undefined) target.company = patch.company;
    if (patch.companyId !== undefined) target.companyId = patch.companyId;
    if (patch.allowedCompanies !== undefined) {
      target.allowedCompanies = [...patch.allowedCompanies];
    }
    if (patch.assignedCourses !== undefined) {
      target.assignedCourses = [...patch.assignedCourses];
    }
    if (patch.permissions !== undefined) {
      target.permissions = [...patch.permissions];
    }
    if (patch.passwordHashBcrypt) {
      target.password = patch.passwordHashBcrypt;
      delete target.passwordHash;
      target.isPasswordSet = true;
      target.setupPasswordToken = null;
      target.setupPasswordExpires = null;
      target.resetToken = null;
      target.resetTokenExpiry = null;
    } else if (patch.clearPassword) {
      target.password = null;
      delete target.passwordHash;
      target.isPasswordSet = false;
      target.setupPasswordToken = null;
      target.setupPasswordExpires = null;
      target.resetToken = null;
      target.resetTokenExpiry = null;
    }
    target.updatedAt = now;
    return normalizeUserDoc(target) ?? null;
  };

  if (demo) {
    const updated = applyMemory();
    return { ok: Boolean(updated), user: updated };
  }

  const setFields: Record<string, unknown> = { updatedAt: now };
  const unsetFields: Record<string, ""> = {};

  if (patch.name !== undefined) setFields.name = patch.name;
  if (patch.employeeId !== undefined) {
    setFields.employeeId = patch.employeeId;
    setFields.empId = patch.employeeId;
  }
  if (patch.phone !== undefined) setFields.phone = patch.phone;
  if (patch.branch !== undefined) setFields.branch = patch.branch;
  if (patch.managerEmail !== undefined) {
    setFields.managerEmail = patch.managerEmail;
  }
  if (patch.adminNote !== undefined) setFields.adminNote = patch.adminNote;
  if (patch.lastEmailSentAt !== undefined) {
    setFields.lastEmailSentAt = patch.lastEmailSentAt;
  }
  if (patch.jobTitle !== undefined) setFields.jobTitle = patch.jobTitle;
  if (patch.department !== undefined) setFields.department = patch.department;
  if (patch.isActive !== undefined) setFields.isActive = patch.isActive;
  if (patch.role !== undefined) setFields.role = normalizeRole(patch.role);
  if (patch.company !== undefined) setFields.company = patch.company;
  if (patch.companyId !== undefined) setFields.companyId = patch.companyId;
  if (patch.allowedCompanies !== undefined) {
    setFields.allowedCompanies = [...patch.allowedCompanies];
  }
  if (patch.assignedCourses !== undefined) {
    setFields.assignedCourses = [...patch.assignedCourses];
  }
  if (patch.permissions !== undefined) {
    setFields.permissions = [...patch.permissions];
  }
  if (patch.passwordHashBcrypt) {
    setFields.password = patch.passwordHashBcrypt;
    setFields.isPasswordSet = true;
    setFields.setupPasswordToken = null;
    setFields.setupPasswordExpires = null;
    setFields.resetToken = null;
    setFields.resetTokenExpiry = null;
    unsetFields.passwordHash = "";
  } else if (patch.clearPassword) {
    setFields.password = null;
    setFields.isPasswordSet = false;
    setFields.setupPasswordToken = null;
    setFields.setupPasswordExpires = null;
    setFields.resetToken = null;
    setFields.resetTokenExpiry = null;
    unsetFields.passwordHash = "";
  }

  const orFilters: Filter<User>[] = [{ id: existing.id }];
  if (targetId && targetId !== existing.id) {
    orFilters.push({ id: targetId }, { azureId: targetId });
  }
  if (existing.azureId) {
    orFilters.push({ azureId: existing.azureId });
  }
  if (existing.username) {
    orFilters.push({ username: existing.username.toLowerCase() });
  }
  if (existing.email) {
    orFilters.push({ email: existing.email.toLowerCase() });
  }

  const updateOp: Record<string, unknown> = { $set: setFields };
  if (Object.keys(unsetFields).length > 0) {
    updateOp.$unset = unsetFields;
  }

  try {
    const db = await database();
    const res = await db
      .collection<User>("users")
      .updateOne({ $or: orFilters }, updateOp);
    if (res.matchedCount === 0) {
      return { ok: false };
    }
    const refreshed = await userBy("id", existing.id);
    return { ok: true, user: refreshed ?? null };
  } catch (error) {
    if (activateDemoFallback(error)) {
      const updated = applyMemory();
      return { ok: Boolean(updated), user: updated };
    }
    throw error;
  }
}

export async function createAdminPasswordLinkToken(userId: string): Promise<
  | {
      ok: true;
      token: string;
      expiresAt: Date;
      expiresMinutes: number;
      mode: "setup" | "reset";
      user: User;
    }
  | { ok: false; error: string }
> {
  const existing = await userBy("id", userId);
  if (!existing) {
    return { ok: false, error: "ไม่พบข้อมูลผู้ใช้งานในระบบ" };
  }
  const email = (existing.email || existing.userPrincipalName || "")
    .trim()
    .toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "บัญชีผู้ใช้งานนี้ไม่มีอีเมลที่ถูกต้อง" };
  }

  const crypto = await import("node:crypto");
  const token = crypto.randomBytes(32).toString("hex");
  const expiresMinutes = 60;
  const expiresAt = new Date(Date.now() + expiresMinutes * 60 * 1000);
  const mode: "setup" | "reset" = hasConfiguredPassword(
    existing as User & { passwordHash?: string | null },
  )
    ? "reset"
    : "setup";

  const applyMemory = () => {
    const target = memory().users.find(
      (u) =>
        u.id === existing.id ||
        (existing.azureId && u.azureId === existing.azureId) ||
        String(u.email || "").trim().toLowerCase() === email,
    );
    if (!target) return;
    if (mode === "setup") {
      target.setupPasswordToken = token;
      target.setupPasswordExpires = expiresAt;
      target.isPasswordSet = false;
    } else {
      target.resetToken = token;
      target.resetTokenExpiry = expiresAt;
    }
    target.updatedAt = new Date();
  };

  if (demo) {
    applyMemory();
    return { ok: true, token, expiresAt, expiresMinutes, mode, user: existing };
  }

  const setFields: Record<string, unknown> =
    mode === "setup"
      ? {
          setupPasswordToken: token,
          setupPasswordExpires: expiresAt,
          isPasswordSet: false,
          updatedAt: new Date(),
        }
      : {
          resetToken: token,
          resetTokenExpiry: expiresAt,
          updatedAt: new Date(),
        };

  try {
    const db = await database();
    const emailRegex = new RegExp(`^\\s*${escapeRegex(email)}\\s*$`, "i");
    const orFilters: Record<string, unknown>[] = [
      { id: existing.id },
      { email: emailRegex },
      { userPrincipalName: emailRegex },
      { mail: emailRegex },
    ];
    if (existing.azureId) {
      orFilters.push({ azureId: existing.azureId });
    }
    const res = await db
      .collection<User>("users")
      .updateOne({ $or: orFilters }, { $set: setFields });
    console.log(
      `[Auth][createAdminPasswordLinkToken] บันทึกโทเค็น mode="${mode}" สำหรับ userId="${existing.id}" email="${email}" matchedCount=${res.matchedCount}`,
    );
    return { ok: true, token, expiresAt, expiresMinutes, mode, user: existing };
  } catch (error) {
    if (activateDemoFallback(error)) {
      applyMemory();
      return {
        ok: true,
        token,
        expiresAt,
        expiresMinutes,
        mode,
        user: existing,
      };
    }
    throw error;
  }
}

export async function recordUserLastEmailSent(
  userIdOrEmail: string,
  sentAt = new Date(),
): Promise<Date> {
  const key = String(userIdOrEmail || "").trim();
  if (!key) return sentAt;
  const lower = key.toLowerCase();

  const applyMemory = () => {
    const target = memory().users.find(
      (u) =>
        u.id === key ||
        u.azureId === key ||
        String(u.username || "").trim().toLowerCase() === lower ||
        String(u.email || "").trim().toLowerCase() === lower ||
        String(u.userPrincipalName || "").trim().toLowerCase() === lower,
    );
    if (target) {
      target.lastEmailSentAt = sentAt;
      target.updatedAt = sentAt;
    }
  };

  if (demo) {
    applyMemory();
    return sentAt;
  }

  try {
    const db = await database();
    const emailRegex = new RegExp(`^\\s*${escapeRegex(lower)}\\s*$`, "i");
    await db.collection<User>("users").updateOne(
      {
        $or: [
          { id: key },
          { azureId: key },
          { username: lower },
          { email: emailRegex },
          { userPrincipalName: emailRegex },
        ],
      },
      { $set: { lastEmailSentAt: sentAt, updatedAt: sentAt } },
    );
  } catch (error) {
    if (activateDemoFallback(error)) {
      applyMemory();
    } else {
      console.warn("recordUserLastEmailSent failed:", error);
    }
  }
  return sentAt;
}

export async function recordUserLastLogin(
  userIdOrEmail: string,
  loggedInAt = new Date(),
): Promise<Date> {
  const key = String(userIdOrEmail || "").trim();
  if (!key) return loggedInAt;
  const lower = key.toLowerCase();

  const applyMemory = () => {
    const target = memory().users.find(
      (u) =>
        u.id === key ||
        u.azureId === key ||
        String(u.username || "").trim().toLowerCase() === lower ||
        String(u.email || "").trim().toLowerCase() === lower ||
        String(u.userPrincipalName || "").trim().toLowerCase() === lower,
    );
    if (target) {
      target.lastLoginAt = loggedInAt;
    }
  };

  if (demo) {
    applyMemory();
    return loggedInAt;
  }

  try {
    const db = await database();
    const emailRegex = new RegExp(`^\\s*${escapeRegex(lower)}\\s*$`, "i");
    await db.collection<User>("users").updateOne(
      {
        $or: [
          { id: key },
          { azureId: key },
          { username: lower },
          { email: emailRegex },
          { userPrincipalName: emailRegex },
        ],
      },
      { $set: { lastLoginAt: loggedInAt } },
    );
  } catch (error) {
    if (activateDemoFallback(error)) {
      applyMemory();
    } else {
      console.warn("recordUserLastLogin failed:", error);
    }
  }
  return loggedInAt;
}

export async function throttle(key: string) {
  const since = new Date(Date.now() - 15 * 60000);
  if (demo) return throttleInMemory(key, since);
  try {
    const db = await database();
    await db
      .collection<Attempt>("attempts")
      .createIndex({ at: 1 }, { expireAfterSeconds: 900 });
    if (
      (await db
        .collection<Attempt>("attempts")
        .countDocuments({ key, at: { $gte: since } })) >= 10
    )
      return false;
    await db.collection<Attempt>("attempts").insertOne({ key, at: new Date() });
    return true;
  } catch (error) {
    if (activateDemoFallback(error)) return throttleInMemory(key, since);
    throw error;
  }
}
function throttleInMemory(key: string, since: Date) {
  const m = memory();
  m.attempts = m.attempts.filter((a) => a.at > since);
  if (m.attempts.filter((a) => a.key === key).length >= 10) return false;
  m.attempts.push({ key, at: new Date() });
  return true;
  return true;
}
