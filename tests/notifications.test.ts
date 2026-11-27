import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { signSession } from "../lib/security.ts";
import type { Role } from "../lib/types.ts";
import { memory } from "../lib/store.ts";
import {
  createNotification,
  createBulkNotifications,
  getUserNotifications,
  notifyCourseAudience,
} from "../lib/notifications.ts";
import {
  GET as getNotificationsRoute,
  PATCH as patchNotificationsRoute,
} from "../app/api/notifications/route.ts";
import { PATCH as patchPermissionsRoute } from "../app/api/admin/permissions/route.ts";
import {
  POST as dynamicApiPost,
  PUT as dynamicApiPut,
} from "../app/api/[...path]/route.ts";

function makeAuthedRequest(
  url: string,
  method: string,
  user: { id: string; email: string; role: Role },
  body?: unknown,
) {
  const token = signSession(user.id, user.role);
  return new NextRequest(url, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

test("Notification API: 401 when unauthenticated, returns newest 30 + unreadCount, supports single and markAll PATCH", async () => {
  const store = memory();
  store.notifications = [];

  // 1. Unauthenticated request returns 401
  const unauthRes = await getNotificationsRoute(
    new NextRequest("http://localhost:3000/api/notifications"),
  );
  assert.equal(unauthRes.status, 401);

  const user = { id: "notif-u1", email: "notif-u1@aag.demo", role: "employee" as const };

  // 2. Seed 35 notifications for user + 1 for another user
  for (let i = 1; i <= 35; i++) {
    store.notifications.push({
      id: `n-${i}`,
      userId: user.id,
      title: `แจ้งเตือน #${i}`,
      message: `รายละเอียด #${i}`,
      type: "system",
      link: "/",
      isRead: false,
      createdAt: new Date(Date.now() + i * 1000).toISOString(),
    });
  }
  await createNotification({
    userId: "other-user",
    title: "ของคนอื่น",
    message: "ต้องไม่โผล่ใน user นี้",
    type: "system",
    link: "/",
  });

  // 3. GET returns latest 30 newest-first and accurate unreadCount (35)
  const listRes = await getNotificationsRoute(
    makeAuthedRequest("http://localhost:3000/api/notifications", "GET", user),
  );
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.equal(listJson.ok, true);
  assert.equal(listJson.notifications.length, 30);
  assert.equal(listJson.notifications[0].id, "n-35");
  assert.equal(listJson.unreadCount, 35);

  // 4. PATCH invalid body -> 400
  const badPatch = await patchNotificationsRoute(
    makeAuthedRequest("http://localhost:3000/api/notifications", "PATCH", user, {}),
  );
  assert.equal(badPatch.status, 400);

  // 5. PATCH single notificationId -> decrements unreadCount by 1
  const singlePatch = await patchNotificationsRoute(
    makeAuthedRequest("http://localhost:3000/api/notifications", "PATCH", user, {
      notificationId: "n-35",
    }),
  );
  assert.equal(singlePatch.status, 200);
  const singleJson = await singlePatch.json();
  assert.equal(singleJson.ok, true);
  assert.equal(singleJson.unreadCount, 34);

  // 6. PATCH markAll: true -> clears all unread notifications for this user only
  const allPatch = await patchNotificationsRoute(
    makeAuthedRequest("http://localhost:3000/api/notifications", "PATCH", user, {
      markAll: true,
    }),
  );
  assert.equal(allPatch.status, 200);
  const allJson = await allPatch.json();
  assert.equal(allJson.ok, true);
  assert.equal(allJson.unreadCount, 0);

  const otherCheck = await getUserNotifications("other-user");
  assert.equal(otherCheck.unreadCount, 1);
});

test("Triggers: PATCH /api/admin/permissions and PUT /api/admin/users notify target users accurately", async () => {
  const store = memory();
  store.notifications = [];

  const admin = { id: "demo-admin", email: "admin@aag.demo", role: "admin" as const };
  const targetUserId = "demo-learner";

  // 1. Update menu permissions
  const menuRes = await patchPermissionsRoute(
    makeAuthedRequest(
      "http://localhost:3000/api/admin/permissions",
      "PATCH",
      admin,
      {
        userId: targetUserId,
        permissions: ["view_dashboard", "view_courses", "manage_courses"],
      },
    ),
  );
  assert.equal(menuRes.status, 200);

  // 2. Update allowed companies
  const companyRes = await patchPermissionsRoute(
    makeAuthedRequest(
      "http://localhost:3000/api/admin/permissions",
      "PATCH",
      admin,
      {
        userId: targetUserId,
        allowedCompanies: ["AGE", "AAG+"],
      },
    ),
  );
  assert.equal(companyRes.status, 200);

  // 3. Update assigned courses
  const coursesRes = await patchPermissionsRoute(
    makeAuthedRequest(
      "http://localhost:3000/api/admin/permissions",
      "PATCH",
      admin,
      {
        userId: targetUserId,
        assignedCourses: ["age-safety"],
      },
    ),
  );
  assert.equal(coursesRes.status, 200);

  // 4. Update role via PUT /api/admin/users
  const roleRes = await dynamicApiPut(
    makeAuthedRequest("http://localhost:3000/api/admin/users", "PUT", admin, {
      userId: targetUserId,
      role: "manager",
    }),
    { params: Promise.resolve({ path: ["admin", "users"] }) },
  );
  assert.equal(roleRes.status, 200);

  const { notifications, unreadCount } = await getUserNotifications(targetUserId);
  assert.equal(unreadCount, 4);
  assert.ok(
    notifications.some((n) =>
      n.message.includes("ผู้ดูแลระบบได้ปรับบทบาทของคุณเป็น ผู้จัดการเรียน"),
    ),
  );
  assert.ok(
    notifications.some((n) =>
      n.message.includes("ผู้ดูแลระบบได้อัปเดตสิทธิ์การเข้าถึงเมนูของคุณ"),
    ),
  );
  assert.ok(
    notifications.some((n) =>
      n.message.includes("คุณได้รับสิทธิ์เข้าถึงพื้นที่เรียนรู้บริษัท AGE, AAG+"),
    ),
  );
  assert.ok(
    notifications.some((n) =>
      n.message.includes("ผู้ดูแลระบบได้อัปเดตสิทธิ์การเข้าเรียนคอร์สของคุณ"),
    ),
  );
});

test("Triggers: POST & PUT /api/courses notify only eligible company & course audience and exclude actor", async () => {
  const store = memory();
  store.notifications = [];

  // Ensure deterministic test users exist in memory store
  const testUsers = [
    {
      id: "notif-emp-abm-all",
      name: "ABM All",
      email: "abm-all@aag.demo",
      password: "x",
      role: "employee" as const,
      company: "ABM",
      allowedCompanies: ["ABM"],
      assignedCourses: ["all"],
    },
    {
      id: "notif-emp-abm-none",
      name: "ABM Locked",
      email: "abm-none@aag.demo",
      password: "x",
      role: "employee" as const,
      company: "ABM",
      allowedCompanies: ["ABM"],
      assignedCourses: [],
    },
    {
      id: "notif-emp-age-only",
      name: "AGE Only",
      email: "age-only@aag.demo",
      password: "x",
      role: "employee" as const,
      company: "AGE",
      allowedCompanies: ["AGE"],
      assignedCourses: ["all"],
    },
  ];
  for (const tu of testUsers) {
    const idx = store.users.findIndex((u) => u.id === tu.id);
    if (idx >= 0) store.users[idx] = tu;
    else store.users.push(tu);
  }

  const admin = { id: "demo-admin", email: "admin@aag.demo", role: "admin" as const };

  // 1. Create a new ABM course via POST /api/courses
  const createRes = await dynamicApiPost(
    makeAuthedRequest("http://localhost:3000/api/courses", "POST", admin, {
      title: "มาตรฐานคุณภาพชีวมวล 2026",
      category: "ความปลอดภัย",
      company: "ABM",
      description: "หลักสูตรทดสอบการแจ้งเตือน",
      lessons: [
        {
          id: "l1",
          title: "บทที่ 1",
          minutes: 15,
          content: "เนื้อหาทดสอบ",
        },
      ],
      quiz: {
        question: "คำถามทดสอบ?",
        options: ["ก", "ข"],
        answer: 0,
      },
    }),
    { params: Promise.resolve({ path: ["courses"] }) },
  );
  assert.equal(createRes.status, 200);
  const created = await createRes.json();
  assert.ok(created.id);

  // Eligible ABM user gets "course" notification with direct classroom deep-link
  const abmAllNotifs = await getUserNotifications("notif-emp-abm-all");
  assert.equal(abmAllNotifs.unreadCount, 1);
  assert.equal(abmAllNotifs.notifications[0].type, "course");
  assert.equal(abmAllNotifs.notifications[0].title, "เพิ่มคอร์สเรียนใหม่ใน ABM");
  assert.ok(
    abmAllNotifs.notifications[0].message.includes("มาตรฐานคุณภาพชีวมวล 2026"),
  );
  assert.ok(
    abmAllNotifs.notifications[0].link.includes(`courseId=${created.id}`),
  );
  assert.ok(abmAllNotifs.notifications[0].link.includes("company=ABM"));
  assert.ok(abmAllNotifs.notifications[0].link.includes("lessonId=l1"));

  // Actor (demo-admin) is excluded
  const adminNotifs = await getUserNotifications("demo-admin");
  assert.equal(adminNotifs.unreadCount, 0);

  // User with assignedCourses: [] (locked) is excluded
  const abmLockedNotifs = await getUserNotifications("notif-emp-abm-none");
  assert.equal(abmLockedNotifs.unreadCount, 0);

  // User with only AGE access is excluded
  const ageOnlyNotifs = await getUserNotifications("notif-emp-age-only");
  assert.equal(ageOnlyNotifs.unreadCount, 0);

  // 2. Update the course via PUT /api/courses -> triggers "content" notification
  const updateRes = await dynamicApiPut(
    makeAuthedRequest("http://localhost:3000/api/courses", "PUT", admin, {
      id: created.id,
      title: "มาตรฐานคุณภาพชีวมวล 2026",
      category: "ความปลอดภัย",
      company: "ABM",
      description: "อัปเดตบทเรียนใหม่",
      lessons: [
        {
          id: "l1",
          title: "บทที่ 1",
          minutes: 15,
          content: "เนื้อหาทดสอบ",
        },
        {
          id: "l2",
          title: "บทที่ 2 เพิ่มเติม",
          minutes: 30,
          content: "เนื้อหาใหม่",
        },
      ],
      quiz: {
        question: "คำถามทดสอบ?",
        options: ["ก", "ข"],
        answer: 0,
      },
    }),
    { params: Promise.resolve({ path: ["courses"] }) },
  );
  assert.equal(updateRes.status, 200);

  const abmAllAfterUpdate = await getUserNotifications("notif-emp-abm-all");
  assert.equal(abmAllAfterUpdate.unreadCount, 2);
  const contentNotif = abmAllAfterUpdate.notifications.find(
    (n) => n.type === "content" && n.title === "อัปเดตเนื้อหาหลักสูตร",
  );
  assert.ok(contentNotif);
  assert.ok(contentNotif.link.includes(`courseId=${created.id}`));
  assert.ok(contentNotif.link.includes("company=ABM"));
  assert.ok(contentNotif.link.includes("lessonId=l2"));

  // 3. Direct helper sanity checks
  const bulkSent = await createBulkNotifications(["notif-emp-age-only", "notif-emp-age-only"], {
    title: "ประกาศระบบ",
    message: "ทดสอบการส่งแบบกลุ่ม (dedupe userId)",
    type: "system",
    link: "/",
  });
  assert.equal(bulkSent, 1);

  const audienceCount = await notifyCourseAudience({
    courseId: created.id,
    courseTitle: "มาตรฐานคุณภาพชีวมวล 2026",
    company: "ABM",
    actorUserId: "demo-admin",
    isNewCourse: false,
  });
  assert.ok(audienceCount >= 1);
});
