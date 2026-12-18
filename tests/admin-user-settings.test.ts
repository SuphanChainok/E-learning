import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NextRequest } from "next/server";
import {
  GET as getUserDetail,
  PATCH as patchUserDetail,
  POST as postUserAction,
  DELETE as deleteUserRoute,
} from "../app/api/admin/users/[id]/route.ts";
import { POST as catchAllPost, GET as catchAllGet } from "../app/api/[...path]/route.ts";
import { memory } from "../lib/store.ts";
import { hashPassword, signSession, verifyPassword } from "../lib/security.ts";

function makeReq(
  url: string,
  method: string,
  token?: string,
  body?: unknown,
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      host: "127.0.0.1:3000",
      origin: "http://127.0.0.1:3000",
      "content-type": "application/json",
      ...(token ? { cookie: `aag_session=${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

test("GET/PATCH/POST/DELETE /api/admin/users/[id] enforces admin RBAC and manages profile, companies, role, bcrypt password, clear password, and learning summary", async () => {
  const store = memory();
  const prevUsers = [...store.users];
  const prevProgress = [...store.progress];
  const prevVideoProgress = [...store.videoProgress];
  const prevAttempts = [...store.attempts];

  try {
    const adminToken = signSession("demo-admin", "admin");
    const learnerToken = signSession("demo-learner", "employee");

    const targetId = "user-settings-target";
    store.users.push({
      id: targetId,
      name: "สมชาย ทดสอบ",
      email: "somchai.settings@age.co.th",
      password: "",
      isPasswordSet: false,
      isActive: true,
      role: "employee",
      company: "AGE",
      companyId: "AGE",
      allowedCompanies: ["AGE"],
      jobTitle: "เจ้าหน้าที่",
      department: "ฝ่ายปฏิบัติการ",
    });

    const firstCourse = store.courses[0];
    const secondCourse = store.courses[1];
    store.progress.push({
      userId: targetId,
      courseId: firstCourse.id,
      completed: firstCourse.lessons.map((l) => l.id),
      passed: true,
      quizScore: 1,
      quizTotal: 1,
      completedAt: "2026-10-01T08:00:00.000Z",
    });
    if (secondCourse) {
      const firstLesson = secondCourse.lessons[0];
      if (firstLesson?.videoUrl) {
        const dur = firstLesson.videoDurationSeconds ?? firstLesson.minutes * 60;
        store.progress.push({
          userId: targetId,
          courseId: secondCourse.id,
          completed: [],
          passed: false,
          updatedAt: "2026-10-05T10:30:00.000Z",
        });
        store.videoProgress.push({
          userId: targetId,
          courseId: secondCourse.id,
          lessonId: firstLesson.id,
          currentTime: Math.max(1, Math.floor(dur / 2)),
          maxWatchedTime: Math.max(1, Math.floor(dur / 2)),
          durationSeconds: dur,
          watchedSeconds: Math.max(1, Math.floor(dur / 2)),
          percent: 50,
          completed: false,
          updatedAt: "2026-10-05T10:30:00.000Z",
          revision: 1,
        });
      } else if (firstLesson) {
        store.progress.push({
          userId: targetId,
          courseId: secondCourse.id,
          completed: [firstLesson.id],
          passed: false,
          updatedAt: "2026-10-05T10:30:00.000Z",
        });
      }
    }
    for (const lesson of firstCourse.lessons) {
      if (lesson.videoUrl) {
        const dur = lesson.videoDurationSeconds ?? lesson.minutes * 60;
        store.videoProgress.push({
          userId: targetId,
          courseId: firstCourse.id,
          lessonId: lesson.id,
          currentTime: dur,
          maxWatchedTime: dur,
          durationSeconds: dur,
          watchedSeconds: dur,
          percent: 100,
          completed: true,
          updatedAt: "2026-10-01T08:00:00.000Z",
          revision: 1,
        });
      }
    }

    // 1. Auth checks: 401 unauthenticated, 403 non-admin
    const unauthRes = await getUserDetail(
      makeReq(`http://127.0.0.1:3000/api/admin/users/${targetId}`, "GET"),
      { params: Promise.resolve({ id: targetId }) },
    );
    assert.equal(unauthRes.status, 401);

    const forbiddenRes = await getUserDetail(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${targetId}`,
        "GET",
        learnerToken,
      ),
      { params: Promise.resolve({ id: targetId }) },
    );
    assert.equal(forbiddenRes.status, 403);

    // 2. GET detail as admin: returns hasPassword=false, strips password, returns companies & learningSummary
    const getRes = await getUserDetail(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${targetId}`,
        "GET",
        adminToken,
      ),
      { params: Promise.resolve({ id: targetId }) },
    );
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    assert.equal(getBody.ok, true);
    assert.equal(getBody.user.hasPassword, false);
    assert.equal("password" in getBody.user, false);
    assert.equal("passwordHash" in getBody.user, false);
    assert.equal(getBody.user.isActive, true);
    assert.equal(getBody.user.authSource, "Manual");
    assert.equal(getBody.user.lastLoginAt, null);
    assert.equal(getBody.user.lastEmailSentAt, null);
    assert.ok(Array.isArray(getBody.companies) && getBody.companies.length >= 3);
    assert.equal(getBody.learningSummary.passedCount, 1);
    assert.equal(
      getBody.learningSummary.passedCourses[0].courseId,
      firstCourse.id,
    );
    if (secondCourse) {
      assert.equal(getBody.learningSummary.inProgressCount, 1);
      assert.equal(
        getBody.learningSummary.inProgressCourses[0].courseId,
        secondCourse.id,
      );
      assert.ok(getBody.learningSummary.inProgressCourses[0].progressPercent > 0);
    }

    // 3. PATCH profile (including employeeId, phone, branch, managerEmail, adminNote), multi-company, role, new bcrypt password
    const invalidManagerRes = await patchUserDetail(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${targetId}`,
        "PATCH",
        adminToken,
        { managerEmail: "not-an-email" },
      ),
      { params: Promise.resolve({ id: targetId }) },
    );
    assert.equal(invalidManagerRes.status, 400);

    const patchRes = await patchUserDetail(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${targetId}`,
        "PATCH",
        adminToken,
        {
          name: "สมชาย อัปเดตแล้ว",
          email: "hacked@evil.test",
          employeeId: "EMP-90210",
          phone: "089-123-4567",
          branch: "สำนักงานใหญ่",
          managerEmail: "BOSS@AGE.CO.TH",
          adminNote: "พนักงานกลุ่ม Key Talent ประจำปี 2026",
          jobTitle: "หัวหน้าแผนก",
          department: "ฝ่ายเทคโนโลยีสารสนเทศ",
          isActive: true,
          role: "manager",
          allowedCompanies: ["ABM", "AAG+"],
          company: "ABM",
          newPassword: "NewStrongPass#2026",
        },
      ),
      { params: Promise.resolve({ id: targetId }) },
    );
    assert.equal(patchRes.status, 200);
    const patchBody = await patchRes.json();
    assert.equal(patchBody.ok, true);
    assert.equal(patchBody.user.name, "สมชาย อัปเดตแล้ว");
    assert.equal(patchBody.user.email, "somchai.settings@age.co.th");
    assert.equal(patchBody.user.employeeId, "EMP-90210");
    assert.equal(patchBody.user.phone, "089-123-4567");
    assert.equal(patchBody.user.branch, "สำนักงานใหญ่");
    assert.equal(patchBody.user.managerEmail, "boss@age.co.th");
    assert.equal(
      patchBody.user.adminNote,
      "พนักงานกลุ่ม Key Talent ประจำปี 2026",
    );
    assert.equal(patchBody.user.jobTitle, "หัวหน้าแผนก");
    assert.equal(patchBody.user.department, "ฝ่ายเทคโนโลยีสารสนเทศ");
    assert.equal(patchBody.user.role, "manager");
    assert.equal(patchBody.user.company, "ABM");
    assert.deepEqual(patchBody.user.allowedCompanies, ["ABM", "AAG+"]);
    assert.equal(patchBody.user.hasPassword, true);
    assert.equal("password" in patchBody.user, false);

    // Stored hash must be bcrypt and verify properly
    const storedAfterPatch = store.users.find((u) => u.id === targetId);
    assert.ok(storedAfterPatch?.password?.startsWith("$2"));
    assert.equal(
      verifyPassword("NewStrongPass#2026", storedAfterPatch!.password!),
      true,
    );

    // 4. POST send password link (mode="reset" when user has password)
    const sendLinkRes = await postUserAction(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${targetId}`,
        "POST",
        adminToken,
        { action: "send-password-link" },
      ),
      { params: Promise.resolve({ id: targetId }) },
    );
    assert.equal(sendLinkRes.status, 200);
    const sendLinkBody = await sendLinkRes.json();
    assert.equal(sendLinkBody.ok, true);
    assert.equal(sendLinkBody.mode, "reset");
    assert.ok(sendLinkBody.lastEmailSentAt);
    assert.ok(storedAfterPatch?.resetToken);
    assert.ok(storedAfterPatch?.lastEmailSentAt);

    // 5. PATCH clearPassword resets password to null/empty and sets hasPassword=false
    const clearRes = await patchUserDetail(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${targetId}`,
        "PATCH",
        adminToken,
        { clearPassword: true },
      ),
      { params: Promise.resolve({ id: targetId }) },
    );
    assert.equal(clearRes.status, 200);
    const clearBody = await clearRes.json();
    assert.equal(clearBody.user.hasPassword, false);
    assert.equal(storedAfterPatch?.isPasswordSet, false);
    assert.ok(!storedAfterPatch?.password);

    // 6. POST send password link after clear -> mode="setup"
    const setupLinkRes = await postUserAction(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${targetId}`,
        "POST",
        adminToken,
        { action: "send-password-link" },
      ),
      { params: Promise.resolve({ id: targetId }) },
    );
    assert.equal(setupLinkRes.status, 200);
    const setupLinkBody = await setupLinkRes.json();
    assert.equal(setupLinkBody.mode, "setup");
    assert.ok(storedAfterPatch?.setupPasswordToken);

    // 7. Deactivating a user blocks login (403) and invalidates session
    storedAfterPatch!.password = hashPassword("TempPass@2026");
    const deactivateRes = await patchUserDetail(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${targetId}`,
        "PATCH",
        adminToken,
        { isActive: false },
      ),
      { params: Promise.resolve({ id: targetId }) },
    );
    assert.equal(deactivateRes.status, 200);
    assert.equal((await deactivateRes.json()).user.isActive, false);

    const inactiveLoginRes = await catchAllPost(
      makeReq("http://127.0.0.1:3000/api/auth/login", "POST", undefined, {
        email: "somchai.settings@age.co.th",
        password: "TempPass@2026",
      }),
      { params: Promise.resolve({ path: ["auth", "login"] }) },
    );
    assert.equal(inactiveLoginRes.status, 403);

    const inactiveToken = signSession(targetId, "manager");
    const inactiveSessionRes = await catchAllGet(
      makeReq("http://127.0.0.1:3000/api/auth/session", "GET", inactiveToken),
      { params: Promise.resolve({ path: ["auth", "session"] }) },
    );
    assert.equal(inactiveSessionRes.status, 200);
    assert.equal((await inactiveSessionRes.json()).user, null);

    // 8. Admin cannot deactivate or delete self
    const selfDeactivateRes = await patchUserDetail(
      makeReq(
        "http://127.0.0.1:3000/api/admin/users/demo-admin",
        "PATCH",
        adminToken,
        { isActive: false },
      ),
      { params: Promise.resolve({ id: "demo-admin" }) },
    );
    assert.equal(selfDeactivateRes.status, 400);

    const selfDeleteRes = await deleteUserRoute(
      makeReq(
        "http://127.0.0.1:3000/api/admin/users/demo-admin",
        "DELETE",
        adminToken,
      ),
      { params: Promise.resolve({ id: "demo-admin" }) },
    );
    assert.equal(selfDeleteRes.status, 400);
    const selfDeleteBody = await selfDeleteRes.json();
    assert.equal(
      selfDeleteBody.error,
      "ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้",
    );

    // 9. GET /api/admin/users reports canDelete, deleteBlockReason, lastLoginAt, and global cross-company learning history
    const targetRecord = store.users.find((u) => u.id === targetId);
    if (targetRecord) {
      targetRecord.lastLoginAt = new Date("2026-10-06T09:15:00.000Z");
    }

    // User with NO lastLoginAt and 0 passed courses, BUT has in-progress video watch in another company (ABM)
    const crossCompanyLearnerId = `user-abm-video-only-${Date.now()}`;
    store.users.push({
      id: crossCompanyLearnerId,
      name: "พนักงานข้ามบริษัท กำลังดูคลิป",
      email: "cross.company@abm.co.th",
      role: "employee",
      company: "AGE",
      companyId: "AGE",
      isActive: true,
      lastLoginAt: null,
    });
    store.videoProgress.push({
      userId: crossCompanyLearnerId,
      courseId: "abm-biomass",
      lessonId: "abm-lesson-1",
      currentTime: 12,
      maxWatchedTime: 12,
      durationSeconds: 120,
      watchedSeconds: 12,
      percent: 10,
      completed: false,
      updatedAt: "2026-10-06T10:00:00.000Z",
      revision: 1,
    });

    // User with NO lastLoginAt AND NO learning/quiz/cert history in ANY company -> canDelete = true
    const neverUsedId = `user-never-used-${Date.now()}`;
    const avatarDir = join(process.cwd(), "uploads", "avatars");
    const avatarFile = `${neverUsedId}-custom.png`;
    const avatarPath = join(avatarDir, avatarFile);
    await mkdir(avatarDir, { recursive: true });
    await writeFile(avatarPath, Buffer.from("fake-avatar-bytes", "utf8"));

    store.users.push({
      id: neverUsedId,
      name: "พนักงานใหม่ ยังไม่เคยใช้งาน",
      email: "newbie.neverused@age.co.th",
      role: "employee",
      company: "AGE",
      companyId: "AGE",
      isActive: true,
      lastLoginAt: null,
      avatarUrl: `/api/avatars/${avatarFile}?t=123`,
      avatarSource: "custom",
    });

    const listRes = await catchAllGet(
      makeReq("http://127.0.0.1:3000/api/admin/users", "GET", adminToken),
      { params: Promise.resolve({ path: ["admin", "users"] }) },
    );
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    const loggedInRow = listData.users.find(
      (u: { id: string }) => u.id === targetId,
    );
    const crossCompanyRow = listData.users.find(
      (u: { id: string }) => u.id === crossCompanyLearnerId,
    );
    const neverUsedRow = listData.users.find(
      (u: { id: string }) => u.id === neverUsedId,
    );
    const selfRow = listData.users.find(
      (u: { id: string }) => u.id === "demo-admin",
    );
    assert.equal(loggedInRow?.lastLoginAt, "2026-10-06T09:15:00.000Z");
    assert.equal(loggedInRow?.canDelete, false);
    assert.equal(
      loggedInRow?.deleteBlockReason,
      "มีประวัติการเข้าสู่ระบบหรือการเรียนในระบบแล้ว",
    );
    assert.equal(crossCompanyRow?.lastLoginAt, null);
    assert.equal(crossCompanyRow?.hasLearningHistory, true);
    assert.equal(crossCompanyRow?.canDelete, false);
    assert.equal(
      crossCompanyRow?.deleteBlockReason,
      "มีประวัติการเข้าสู่ระบบหรือการเรียนในระบบแล้ว",
    );
    assert.equal(selfRow?.canDelete, false);
    assert.equal(neverUsedRow?.lastLoginAt, null);
    assert.equal(neverUsedRow?.hasLearningHistory, false);
    assert.equal(neverUsedRow?.canDelete, true);

    // 10. DELETE /api/admin/users/[id] MUST block deleting a user who has lastLoginAt OR cross-company progress (400 Bad Request)
    const blockedDeleteRes = await deleteUserRoute(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${targetId}`,
        "DELETE",
        adminToken,
      ),
      { params: Promise.resolve({ id: targetId }) },
    );
    assert.equal(blockedDeleteRes.status, 400);
    const blockedDeleteBody = await blockedDeleteRes.json();
    assert.equal(
      blockedDeleteBody.error,
      "ไม่สามารถลบบัญชีนี้ได้ เนื่องจากผู้ใช้งานมีประวัติการเข้าสู่ระบบหรือการเรียนในระบบแล้ว",
    );

    const blockedCrossCompanyRes = await deleteUserRoute(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${crossCompanyLearnerId}`,
        "DELETE",
        adminToken,
      ),
      { params: Promise.resolve({ id: crossCompanyLearnerId }) },
    );
    assert.equal(blockedCrossCompanyRes.status, 400);
    const blockedCrossBody = await blockedCrossCompanyRes.json();
    assert.equal(
      blockedCrossBody.error,
      "ไม่สามารถลบบัญชีนี้ได้ เนื่องจากผู้ใช้งานมีประวัติการเข้าสู่ระบบหรือการเรียนในระบบแล้ว",
    );
    assert.equal(
      store.users.some((u) => u.id === crossCompanyLearnerId),
      true,
    );

    // 11. Non-admin cannot delete any user (403 Forbidden)
    const nonAdminDeleteRes = await deleteUserRoute(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${neverUsedId}`,
        "DELETE",
        learnerToken,
      ),
      { params: Promise.resolve({ id: neverUsedId }) },
    );
    assert.equal(nonAdminDeleteRes.status, 403);

    // 12. DELETE /api/admin/users/[id] deletes user WITHOUT login or learning history and cleans up avatar file on disk
    const deleteRes = await deleteUserRoute(
      makeReq(
        `http://127.0.0.1:3000/api/admin/users/${neverUsedId}`,
        "DELETE",
        adminToken,
      ),
      { params: Promise.resolve({ id: neverUsedId }) },
    );
    assert.equal(deleteRes.status, 200);
    assert.equal(
      store.users.some((u) => u.id === neverUsedId),
      false,
    );
    let avatarStillExists = true;
    try {
      await stat(avatarPath);
    } catch {
      avatarStillExists = false;
    }
    assert.equal(
      avatarStillExists,
      false,
      "Avatar file on disk must be deleted when user is deleted",
    );
  } finally {
    store.users = prevUsers;
    store.progress = prevProgress;
    store.videoProgress = prevVideoProgress;
    store.attempts = prevAttempts;
  }
});
