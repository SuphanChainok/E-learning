import { randomUUID } from "node:crypto";
import { database, demo, memory, activateDemoFallback } from "./store.ts";
import {
  isAdminRole,
  normalizeCompanyCode,
  type NotificationRecord,
  type NotificationType,
  type User,
} from "./types.ts";
import { isSuperAdminRole } from "./permissions.ts";

export interface NotificationPayload {
  title: string;
  message: string;
  type?: NotificationType;
  link?: string;
}

export interface CreateNotificationInput extends NotificationPayload {
  userId: string;
}

interface StoredNotificationDoc {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  link: string;
  isRead: boolean;
  createdAt: Date | string;
}

let notificationIndexesReady = false;

async function ensureNotificationIndexes() {
  if (notificationIndexesReady || demo) return;
  try {
    const db = await database();
    const col = db.collection<StoredNotificationDoc>("notifications");
    await Promise.all([
      col.createIndex({ userId: 1, createdAt: -1 }),
      col.createIndex({ userId: 1, isRead: 1 }),
    ]);
    notificationIndexesReady = true;
  } catch {
    // non-fatal
  }
}

function toRecord(doc: StoredNotificationDoc): NotificationRecord {
  const created =
    doc.createdAt instanceof Date
      ? doc.createdAt.toISOString()
      : new Date(doc.createdAt || Date.now()).toISOString();
  return {
    id: String(doc.id || ""),
    userId: String(doc.userId || ""),
    title: String(doc.title || ""),
    message: String(doc.message || ""),
    type: doc.type || "system",
    link: String(doc.link || "/"),
    isRead: Boolean(doc.isRead),
    createdAt: created,
  };
}

function pushToMemory(items: StoredNotificationDoc[]) {
  const store = memory();
  if (!Array.isArray(store.notifications)) {
    store.notifications = [];
  }
  for (const item of items) {
    store.notifications.push(toRecord(item));
  }
}

/**
 * Helper กลางสร้างการแจ้งเตือน 1 รายการ (ห่อด้วย try/catch เสมอ เพื่อไม่ให้กระทบ API หลัก)
 */
export async function createNotification(
  input: CreateNotificationInput,
): Promise<NotificationRecord | null> {
  try {
    const userId = String(input.userId || "").trim();
    const title = String(input.title || "").trim();
    const message = String(input.message || "").trim();
    if (!userId || !title || !message) return null;

    const doc: StoredNotificationDoc = {
      id: randomUUID(),
      userId,
      title,
      message,
      type: input.type || "system",
      link: String(input.link || "/").trim() || "/",
      isRead: false,
      createdAt: new Date(),
    };

    if (demo) {
      pushToMemory([doc]);
      return toRecord(doc);
    }

    try {
      await ensureNotificationIndexes();
      const db = await database();
      await db.collection<StoredNotificationDoc>("notifications").insertOne(doc);
      return toRecord(doc);
    } catch (err) {
      if (activateDemoFallback(err)) {
        pushToMemory([doc]);
        return toRecord(doc);
      }
      console.warn("[Notification] createNotification DB error:", err);
      return null;
    }
  } catch (err) {
    console.warn("[Notification] createNotification error:", err);
    return null;
  }
}

/**
 * Helper กลางสร้างการแจ้งเตือนจำนวนมากพร้อมกัน (ห่อด้วย try/catch เสมอ)
 */
export async function createBulkNotifications(
  userIds: string[],
  payload: NotificationPayload,
): Promise<number> {
  try {
    const uniqueUserIds = Array.from(
      new Set(userIds.map((id) => String(id || "").trim()).filter(Boolean)),
    );
    const title = String(payload.title || "").trim();
    const message = String(payload.message || "").trim();
    if (uniqueUserIds.length === 0 || !title || !message) return 0;

    const now = new Date();
    const docs: StoredNotificationDoc[] = uniqueUserIds.map((userId) => ({
      id: randomUUID(),
      userId,
      title,
      message,
      type: payload.type || "system",
      link: String(payload.link || "/").trim() || "/",
      isRead: false,
      createdAt: now,
    }));

    if (demo) {
      pushToMemory(docs);
      return docs.length;
    }

    try {
      await ensureNotificationIndexes();
      const db = await database();
      await db
        .collection<StoredNotificationDoc>("notifications")
        .insertMany(docs, { ordered: false });
      return docs.length;
    } catch (err) {
      if (activateDemoFallback(err)) {
        pushToMemory(docs);
        return docs.length;
      }
      console.warn("[Notification] createBulkNotifications DB error:", err);
      return 0;
    }
  } catch (err) {
    console.warn("[Notification] createBulkNotifications error:", err);
    return 0;
  }
}

/**
 * ตรวจสอบว่า User มีสิทธิ์เข้าถึงบริษัทและคอร์สเรียนนี้หรือไม่ แล้วส่งแจ้งเตือนแบบกลุ่ม (ยกเว้นผู้สร้าง/ผู้แก้ไข)
 */
export async function notifyCourseAudience(params: {
  courseId: string;
  courseTitle: string;
  company: string;
  actorUserId?: string;
  isNewCourse: boolean;
  lessonId?: string;
}): Promise<number> {
  try {
    const courseCompany = normalizeCompanyCode(params.company) || "AGE";
    const actorId = String(params.actorUserId || "").trim();

    let allUsers: User[] = [];
    if (demo) {
      allUsers = memory().users;
    } else {
      try {
        const db = await database();
        allUsers = await db
          .collection<User>("users")
          .find(
            {},
            {
              projection: {
                _id: 0,
                id: 1,
                azureId: 1,
                email: 1,
                role: 1,
                company: 1,
                companyId: 1,
                allowedCompanies: 1,
                assignedCourses: 1,
              },
            },
          )
          .toArray();
      } catch (err) {
        if (activateDemoFallback(err)) {
          allUsers = memory().users;
        } else {
          console.warn("[Notification] notifyCourseAudience user fetch error:", err);
          return 0;
        }
      }
    }

    const recipientIds: string[] = [];
    for (const u of allUsers) {
      const uid = String(u.id || u.azureId || u.email || "").trim();
      if (!uid) continue;

      // ยกเว้นตัวผู้สร้าง / ผู้แก้ไขคอร์สเอง
      if (
        actorId &&
        (uid === actorId ||
          (u.azureId && u.azureId === actorId) ||
          (u.email && u.email === actorId))
      ) {
        continue;
      }

      // 1. ตรวจสิทธิ์เข้าถึงบริษัทของคอร์ส (เคารพ allowedCompanies: [] ที่ถูกเพิกถอนด้วย)
      const userHomeCompany = normalizeCompanyCode(u.companyId || u.company || "");
      const hasExplicitCompanies = Array.isArray(u.allowedCompanies);
      const explicitCompanies = hasExplicitCompanies
        ? u.allowedCompanies!
            .map((c) => String(c || "").trim())
            .filter(Boolean)
        : [];
      const hasCompanyAccess =
        isSuperAdminRole(u.role) ||
        (hasExplicitCompanies
          ? explicitCompanies.some((c) => {
              const norm = normalizeCompanyCode(c);
              return c === "*" || norm === "ALL" || norm === courseCompany;
            })
          : isAdminRole(u.role) ||
            !userHomeCompany ||
            userHomeCompany === courseCompany);

      if (!hasCompanyAccess) continue;

      // 2. ตรวจสิทธิ์เข้าเรียนคอร์สนี้ (รองรับทั้ง assignedCourses / courseAccessMode / allowedCourses)
      const extUser = u as User & {
        courseAccessMode?: string;
        allowedCourses?: string[];
      };
      const hasCourseAccess =
        extUser.courseAccessMode === "all" ||
        !Array.isArray(u.assignedCourses) ||
        u.assignedCourses.includes("all") ||
        u.assignedCourses.includes(params.courseId) ||
        (Array.isArray(extUser.allowedCourses) &&
          extUser.allowedCourses.includes(params.courseId));

      if (!hasCourseAccess) continue;

      recipientIds.push(uid);
    }

    if (recipientIds.length === 0) return 0;

    const query = new URLSearchParams({
      view: "classroom",
      courseId: params.courseId,
      course: params.courseId,
      company: courseCompany,
    });
    const cleanLessonId = String(params.lessonId || "").trim();
    if (cleanLessonId) {
      query.set("lessonId", cleanLessonId);
    }
    const courseLink = `/?${query.toString()}`;

    return await createBulkNotifications(recipientIds, {
      title: params.isNewCourse
        ? `เพิ่มคอร์สเรียนใหม่ใน ${courseCompany}`
        : "อัปเดตเนื้อหาหลักสูตร",
      message: params.isNewCourse
        ? `หลักสูตร '${params.courseTitle}' พร้อมให้คุณเริ่มศึกษาแล้ว`
        : `มีการเพิ่มหรือปรับปรุงบทเรียนใหม่ในหลักสูตร '${params.courseTitle}'`,
      type: params.isNewCourse ? "course" : "content",
      link: courseLink,
    });
  } catch (err) {
    console.warn("[Notification] notifyCourseAudience error:", err);
    return 0;
  }
}

/**
 * ดึงรายการแจ้งเตือนล่าสุดของ User (จำกัด limit รายการ) พร้อมยอดยังไม่อ่าน (unreadCount)
 */
export async function getUserNotifications(
  userId: string,
  limit = 30,
): Promise<{ notifications: NotificationRecord[]; unreadCount: number }> {
  const uid = String(userId || "").trim();
  if (!uid) return { notifications: [], unreadCount: 0 };

  const readFromMemory = () => {
    const all = (memory().notifications ?? [])
      .filter((n) => n.userId === uid)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    const unreadCount = all.filter((n) => !n.isRead).length;
    return {
      notifications: all.slice(0, limit),
      unreadCount,
    };
  };

  if (demo) {
    return readFromMemory();
  }

  try {
    await ensureNotificationIndexes();
    const db = await database();
    const col = db.collection<StoredNotificationDoc>("notifications");
    const [docs, unreadCount] = await Promise.all([
      col
        .find({ userId: uid }, { projection: { _id: 0 } })
        .sort({ createdAt: -1 })
        .limit(limit)
        .toArray(),
      col.countDocuments({ userId: uid, isRead: false }),
    ]);
    return {
      notifications: docs.map(toRecord),
      unreadCount,
    };
  } catch (err) {
    if (activateDemoFallback(err)) {
      return readFromMemory();
    }
    throw err;
  }
}

/**
 * ทำเครื่องหมายว่าอ่านแล้ว (รายรายการ หรือ อ่านทั้งหมด)
 */
export async function markNotificationsRead(
  userId: string,
  options: { notificationId?: string; markAll?: boolean },
): Promise<{ ok: boolean; unreadCount: number }> {
  const uid = String(userId || "").trim();
  if (!uid) return { ok: false, unreadCount: 0 };

  const applyMemory = () => {
    const list = memory().notifications ?? [];
    for (const item of list) {
      if (item.userId !== uid) continue;
      if (options.markAll) {
        item.isRead = true;
      } else if (options.notificationId && item.id === options.notificationId) {
        item.isRead = true;
      }
    }
    const unreadCount = list.filter((n) => n.userId === uid && !n.isRead).length;
    return { ok: true, unreadCount };
  };

  if (demo) {
    return applyMemory();
  }

  try {
    const db = await database();
    const col = db.collection<StoredNotificationDoc>("notifications");
    if (options.markAll) {
      await col.updateMany(
        { userId: uid, isRead: false },
        { $set: { isRead: true } },
      );
    } else if (options.notificationId) {
      await col.updateOne(
        { id: options.notificationId, userId: uid },
        { $set: { isRead: true } },
      );
    }
    const unreadCount = await col.countDocuments({ userId: uid, isRead: false });
    return { ok: true, unreadCount };
  } catch (err) {
    if (activateDemoFallback(err)) {
      return applyMemory();
    }
    throw err;
  }
}
