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
  normalizeRole,
  normalizeCompanyCode,
  resolveCourseCompany,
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

function ensureCoreIndexesInBackground(db: Awaited<ReturnType<typeof connectToDatabase>>) {
  if (coreIndexesStarted) return;
  coreIndexesStarted = true;
  void Promise.allSettled([
    db.collection("users").createIndex({ id: 1 }),
    db.collection("users").createIndex({ azureId: 1 }),
    db.collection("users").createIndex({ email: 1 }),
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
function normalizeUserDoc(u: User | null | undefined): User | null | undefined {
  if (!u) return u;
  const hasPassword = Boolean(u.password && String(u.password).trim());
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
  return {
    ...u,
    id: u.id || u.azureId || u.email || u.userPrincipalName || "",
    name: u.name || u.displayName || u.userPrincipalName || u.email || "ผู้ใช้งาน",
    email: u.email || u.userPrincipalName || "",
    role: normalizeRole(u.role),
    permissions: normalizedPermissions,
    ...(normalizedAllowedCompanies !== undefined
      ? { allowedCompanies: normalizedAllowedCompanies }
      : {}),
    isPasswordSet:
      typeof u.isPasswordSet === "boolean" ? u.isPasswordSet : hasPassword,
  };
}
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
export async function userBy(
  field: "id" | "email",
  value: string,
): Promise<User | null | undefined> {
  const normalized = value.trim().toLowerCase();
  if (demo) {
    return normalizeUserDoc(
      memory().users.find((u) =>
        field === "id"
          ? u.id === value ||
          u.azureId === value ||
          u.email.toLowerCase() === normalized
          : u.email.toLowerCase() === normalized ||
          (u.userPrincipalName || "").toLowerCase() === normalized,
      ),
    );
  }
  try {
    const col = (await database()).collection<User>("users");
    // ค้นหาแบบ Exact Index Lookup ก่อน เพื่อหลีกเลี่ยง Full Collection Scan จาก $or + RegExp
    let doc = await col.findOne(
      field === "id" ? { id: value } : { email: normalized },
      { projection: { _id: 0 } },
    );
    if (!doc) {
      const emailRegex = new RegExp(`^${escapeRegex(normalized)}$`, "i");
      const fallbackQuery =
        field === "id"
          ? {
              $or: [
                { azureId: value },
                { email: normalized },
                { email: emailRegex },
              ],
            }
          : {
              $or: [
                { email: emailRegex },
                { userPrincipalName: emailRegex },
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
        memory().users.find((u) =>
          field === "id"
            ? u.id === value || u.azureId === value
            : u.email.toLowerCase() === normalized ||
            (u.userPrincipalName || "").toLowerCase() === normalized,
        ),
      );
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

  if (demo) {
    const store = memory();
    const u = store.users.find(
      (item) => item.email.toLowerCase() === email || item.id === user.id,
    );
    if (u) {
      u.resetToken = token;
      u.resetTokenExpiry = expiresAt;
    }
    return { token, expiresAt, user };
  }

  try {
    const db = await database();
    await db.collection("users").updateOne(
      { email },
      { $set: { resetToken: token, resetTokenExpiry: expiresAt, updatedAt: new Date() } },
    );
    return { token, expiresAt, user };
  } catch (error) {
    if (activateDemoFallback(error)) {
      const store = memory();
      const u = store.users.find(
        (item) => item.email.toLowerCase() === email || item.id === user.id,
      );
      if (u) {
        u.resetToken = token;
        u.resetTokenExpiry = expiresAt;
      }
      return { token, expiresAt, user };
    }
    throw error;
  }
}

export type FirstTimeSetupTokenResult =
  | { ok: true; token: string; expiresAt: Date; user: User }
  | { ok: false; code: "NOT_FOUND" | "ALREADY_SET"; error: string };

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

  const hasExistingPassword = Boolean(user.password && String(user.password).trim());
  if (user.isPasswordSet === true && hasExistingPassword) {
    return {
      ok: false,
      code: "ALREADY_SET",
      error: "บัญชีนี้มีรหัสผ่านอยู่แล้ว กรุณาใช้เมนู 'ลืมรหัสผ่าน?'",
    };
  }

  const crypto = await import("node:crypto");
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // หมดอายุใน 30 นาที

  const applyMemoryUpdate = () => {
    const store = memory();
    const u = store.users.find(
      (item) =>
        item.email.toLowerCase() === email ||
        (item.userPrincipalName || "").toLowerCase() === email ||
        item.id === user.id,
    );
    if (u) {
      u.setupPasswordToken = token;
      u.setupPasswordExpires = expiresAt;
      if (typeof u.isPasswordSet !== "boolean") {
        u.isPasswordSet = false;
      }
    }
  };

  if (demo) {
    applyMemoryUpdate();
    return { ok: true, token, expiresAt, user };
  }

  try {
    const db = await database();
    const emailRegex = new RegExp(`^${escapeRegex(email)}$`, "i");
    await db.collection("users").updateOne(
      {
        $or: [
          { email: emailRegex },
          { userPrincipalName: emailRegex },
          ...(user.id ? [{ id: user.id }] : []),
        ],
      },
      {
        $set: {
          setupPasswordToken: token,
          setupPasswordExpires: expiresAt,
          isPasswordSet: false,
          updatedAt: new Date(),
        },
      },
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

  if (demo) {
    let existing = memory().users.find(
      (u) =>
        u.email.toLowerCase() === email ||
        u.azureId === azureId ||
        u.id === azureId,
    );
    if (existing) {
      existing.azureId = azureId;
      existing.displayName = displayName;
      existing.name = existing.name || displayName;
      existing.email = email;
      existing.userPrincipalName = profile.userPrincipalName ?? email;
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
      userPrincipalName: profile.userPrincipalName ?? email,
      jobTitle: profile.jobTitle ?? null,
      department: profile.department ?? null,
      password: "",
      role: "employee",
      createdAt: now,
      updatedAt: now,
    };
    memory().users.push(created);
    return created;
  }

  const db = await database();
  const col = db.collection<User>("users");
  const existing = await col.findOne(
    { $or: [{ email }, { azureId }, { id: azureId }] },
    { projection: { _id: 0 } },
  );

  if (existing) {
    const resolvedId = existing.id || existing.azureId || azureId;
    const resolvedName = existing.name || displayName;
    await col.updateOne(
      { $or: [{ email }, { azureId }, { id: resolvedId }] },
      {
        $set: {
          id: resolvedId,
          azureId,
          displayName,
          name: resolvedName,
          email,
          userPrincipalName: profile.userPrincipalName ?? email,
          jobTitle: profile.jobTitle ?? existing.jobTitle ?? null,
          department: profile.department ?? existing.department ?? null,
          updatedAt: now,
        },
      },
    );
    return {
      ...existing,
      id: resolvedId,
      azureId,
      displayName,
      name: resolvedName,
      email,
      userPrincipalName: profile.userPrincipalName ?? email,
      jobTitle: profile.jobTitle ?? existing.jobTitle ?? null,
      department: profile.department ?? existing.department ?? null,
      updatedAt: now,
    };
  }

  await col.updateOne(
    { $or: [{ email }, { azureId }] },
    {
      $set: {
        azureId,
        displayName,
        name: displayName,
        email,
        userPrincipalName: profile.userPrincipalName ?? email,
        jobTitle: profile.jobTitle ?? null,
        department: profile.department ?? null,
        updatedAt: now,
      },
      $setOnInsert: {
        id: azureId,
        role: "employee" as const,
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
  if (demo) {
    if (await userBy("email", user.email)) throw Error("Duplicate");
    memory().users.push(user);
  } else {
    const db = await database();
    await db
      .collection<User>("users")
      .createIndex({ email: 1 }, { unique: true });
    await db.collection<User>("users").insertOne(user);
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

export async function deleteUser(userId: string) {
  if (demo) {
    const store = memory();
    store.users = store.users.filter(
      (x) => x.id !== userId && x.azureId !== userId && x.email !== userId,
    );
    store.progress = store.progress.filter((p) => p.userId !== userId);
    store.videoProgress = store.videoProgress.filter(
      (v) => v.userId !== userId,
    );
  } else {
    try {
      const db = await database();
      await Promise.all([
        db.collection<User>("users").deleteOne({
          $or: [{ id: userId }, { azureId: userId }, { email: userId }],
        }),
        db.collection<Progress>("progress").deleteMany({ userId }),
        db.collection<VideoProgress>("video_progress").deleteMany({ userId }),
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
export async function saveProgress(
  userId: string,
  courseId: string,
  update: ProgressUpdate,
) {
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
    }
    if (typeof update.quizScore === "number") p.quizScore = update.quizScore;
    if (typeof update.quizTotal === "number") p.quizTotal = update.quizTotal;
    return;
  }
  const db = await database();
  await db
    .collection<Progress>("progress")
    .createIndex({ userId: 1, courseId: 1 }, { unique: true });
  const fields: Partial<Progress> = { updatedAt: new Date().toISOString() };
  if (update.passed)
    Object.assign(fields, {
      passed: true,
      completedAt: new Date().toISOString(),
    });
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
  if (demo) {
    const mem = memory();
    users = mem.users;
    progress = mem.progress;
    videos = mem.videoProgress;
    pdfs = mem.pdfProgress ?? [];
  } else {
    try {
      const db = await database();
      [users, progress, videos, pdfs] = await Promise.all([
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
    } catch (error) {
      if (!activateDemoFallback(error)) throw error;
      const mem = memory();
      users = mem.users;
      progress = mem.progress;
      videos = mem.videoProgress;
      pdfs = mem.pdfProgress ?? [];
    }
  }
  const courses = await allCourses();
  return users.map(({ password, ...u }) => {
    const uid = u.id || u.azureId || "";
    const uname =
      u.name || u.displayName || u.userPrincipalName || "ผู้ใช้งาน";
    const uemail = u.email || u.userPrincipalName || "";
    return {
      ...u,
      id: uid,
      name: uname,
      email: uemail,
      role: normalizeRole(u.role),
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
