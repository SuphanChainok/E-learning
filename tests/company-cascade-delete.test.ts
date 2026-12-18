import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { access, mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  companyExistsInSystem,
  extractLocalDiskAsset,
  isProtectedBuiltinAsset,
} from "../lib/company-service.ts";
import { readSessionPayload, signSession } from "../lib/security.ts";
import { memory } from "../lib/store.ts";
import { POST as companiesPost } from "../app/api/companies/route.ts";
import { DELETE as adminCompanyDelete } from "../app/api/admin/companies/[id]/route.ts";
import { DELETE as clearActiveCompanyDelete } from "../app/api/user/select-company/route.ts";
import { GET as apiGet } from "../app/api/[...path]/route.ts";

test("extractLocalDiskAsset normalizes local paths safely and protects built-in assets", () => {
  const apiVid = extractLocalDiskAsset("/api/videos/upload-123.mp4");
  const staticVid = extractLocalDiskAsset("/videos/upload-123.mp4?v=1");
  assert.ok(apiVid && staticVid);
  assert.equal(apiVid.normalizedRelPath, "/videos/upload-123.mp4");
  assert.equal(apiVid.diskPath, staticVid.diskPath);

  assert.equal(
    extractLocalDiskAsset("https://drive.google.com/file/d/abc/view"),
    null,
  );
  assert.equal(extractLocalDiskAsset("data:image/png;base64,AAAA"), null);
  assert.equal(extractLocalDiskAsset("/videos/../../package.json"), null);

  assert.equal(isProtectedBuiltinAsset("/images/logos/age-logo.png"), true);
  assert.equal(isProtectedBuiltinAsset("/videos/learning-demo.mp4"), true);
  assert.equal(isProtectedBuiltinAsset("/videos/upload-123.mp4"), false);
});

test("DELETE /api/admin/companies/[id] performs cascade delete, safe disk cleanup, and triggers COMPANY_DELETED guards", async () => {
  const store = memory();
  if (!store.pdfProgress) store.pdfProgress = [];
  const initialCourseCount = store.courses.length;
  const initialUserCount = store.users.length;
  const initialProgressCount = store.progress.length;
  const initialVideoProgCount = store.videoProgress.length;
  const initialPdfProgCount = store.pdfProgress.length;

  const adminCookie = `aag_session=${encodeURIComponent(signSession("demo-admin", "admin", "AGE"))}`;
  const learnerCookie = `aag_session=${encodeURIComponent(signSession("demo-learner", "employee", "AGE"))}`;

  const suffix = `t${Date.now()}`;
  const companyCode = `DELCO${suffix.slice(-4)}`.toUpperCase();
  const logoFile = `custom-logo-${suffix}.png`;
  const coverFile = `cover-${suffix}.jpg`;
  const exclusiveVideoFile = `upload-${suffix}.mp4`;
  const sharedVideoFile = `shared-${suffix}.mp4`;
  const exclusivePdfFile = `doc-${suffix}.pdf`;

  const logoDisk = join(process.cwd(), "public", "images", "logos", logoFile);
  const coverDisk = join(process.cwd(), "public", "images", "courses", coverFile);
  const exclusiveVideoDisk = join(process.cwd(), "public", "videos", exclusiveVideoFile);
  const sharedVideoDisk = join(process.cwd(), "public", "videos", sharedVideoFile);
  const exclusivePdfDisk = join(process.cwd(), "public", "pdfs", exclusivePdfFile);

  const exclusiveCourseId = `course-excl-${suffix}`;
  const sharedCourseId = `course-shared-${suffix}`;
  const otherAgeCourseId = `course-age-ref-${suffix}`;
  const userOnlyDelcoId = `u-delco-only-${suffix}`;
  const userMultiCompId = `u-delco-multi-${suffix}`;

  try {
    // 0. Create real temporary media files on disk
    await mkdir(join(process.cwd(), "public", "images", "logos"), { recursive: true });
    await mkdir(join(process.cwd(), "public", "images", "courses"), { recursive: true });
    await mkdir(join(process.cwd(), "public", "videos"), { recursive: true });
    await mkdir(join(process.cwd(), "public", "pdfs"), { recursive: true });
    await Promise.all([
      writeFile(logoDisk, "logo-bytes"),
      writeFile(coverDisk, "cover-bytes"),
      writeFile(exclusiveVideoDisk, "exclusive-video-bytes"),
      writeFile(sharedVideoDisk, "shared-video-bytes"),
      writeFile(exclusivePdfDisk, "pdf-bytes"),
    ]);

    // 1. Create custom company via POST /api/companies
    const createCompRes = await companiesPost(
      new NextRequest("http://127.0.0.1:3000/api/companies", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          id: companyCode,
          name: `Test Company ${companyCode}`,
          logo: `/images/logos/${logoFile}`,
        }),
      }),
    );
    assert.equal(createCompRes.status, 200);
    assert.equal(await companyExistsInSystem(companyCode), true);

    // 2. Seed exclusive course, shared course, another AGE course referencing sharedVideoFile, users, and progress
    store.courses.push(
      {
        id: exclusiveCourseId,
        title: "Exclusive DELCO Course",
        description: "desc",
        category: "พัฒนาตนเอง",
        company: companyCode,
        companyId: companyCode,
        companyCode,
        thumbnail: `/images/courses/${coverFile}`,
        instructor: "Instructor",
        subtitle: "sub",
        level: "ทุกระดับ",
        color: "mint",
        icon: "spark",
        duration: 15,
        lessons: [
          {
            id: "l1",
            title: "Video Lesson",
            content: "body",
            minutes: 10,
            videoUrl: `/api/videos/${exclusiveVideoFile}`,
            videoDurationSeconds: 600,
            attachmentUrl: `/pdfs/${exclusivePdfFile}`,
          },
          {
            id: "l2",
            title: "Shared Video Lesson",
            content: "body",
            minutes: 5,
            videoUrl: `/videos/${sharedVideoFile}`,
            videoDurationSeconds: 300,
          },
        ],
        quiz: { question: "Q?", options: ["A", "B"], answer: 0 },
      },
      {
        id: sharedCourseId,
        title: "Shared Multi-Company Course",
        description: "desc",
        category: "พัฒนาตนเอง",
        company: companyCode,
        companyId: companyCode,
        companyCode,
        companyIds: [companyCode, "AGE"],
        instructor: "Instructor",
        subtitle: "sub",
        level: "ทุกระดับ",
        color: "blue",
        icon: "spark",
        duration: 5,
        lessons: [
          {
            id: "sl1",
            title: "Shared Lesson",
            content: "body",
            minutes: 5,
          },
        ],
        quiz: { question: "Q?", options: ["A", "B"], answer: 0 },
      } as any,
      {
        id: otherAgeCourseId,
        title: "AGE Course Using Shared Video",
        description: "desc",
        category: "พัฒนาตนเอง",
        company: "AGE",
        companyId: "AGE",
        companyCode: "AGE",
        instructor: "Instructor",
        subtitle: "sub",
        level: "ทุกระดับ",
        color: "mint",
        icon: "spark",
        duration: 5,
        lessons: [
          {
            id: "al1",
            title: "AGE Lesson",
            content: "body",
            minutes: 5,
            videoUrl: `/api/videos/${sharedVideoFile}`,
            videoDurationSeconds: 300,
          },
        ],
        quiz: { question: "Q?", options: ["A", "B"], answer: 0 },
      },
    );

    store.users.push(
      {
        id: userOnlyDelcoId,
        username: `only_${suffix}`,
        name: "Only Delco User",
        role: "employee",
        company: companyCode,
        companyId: companyCode,
        allowedCompanies: [companyCode],
        assignedCourses: [exclusiveCourseId],
      },
      {
        id: userMultiCompId,
        username: `multi_${suffix}`,
        name: "Multi Comp User",
        role: "employee",
        company: companyCode,
        companyId: companyCode,
        allowedCompanies: [companyCode, "AGE"],
        assignedCourses: [exclusiveCourseId, sharedCourseId],
      },
    );

    store.progress.push({
      userId: userOnlyDelcoId,
      courseId: exclusiveCourseId,
      completed: ["l1", "l2"],
      passed: true,
    });
    store.videoProgress.push({
      userId: userOnlyDelcoId,
      courseId: exclusiveCourseId,
      lessonId: "l1",
      currentTime: 600,
      maxWatchedTime: 600,
      completed: true,
      revision: 1,
      updatedAt: new Date().toISOString(),
    });
    store.pdfProgress!.push({
      userId: userOnlyDelcoId,
      courseId: exclusiveCourseId,
      lessonId: "l1",
      completedPages: [1],
      lastPage: 1,
      totalPages: 1,
      progressPercent: 100,
      completed: true,
      revision: 1,
      updatedAt: new Date().toISOString(),
    });

    // 3. RBAC & built-in protection checks
    const forbiddenDel = await adminCompanyDelete(
      new NextRequest(
        `http://127.0.0.1:3000/api/admin/companies/${companyCode}`,
        { method: "DELETE", headers: { cookie: learnerCookie } },
      ),
      { params: Promise.resolve({ id: companyCode }) },
    );
    assert.equal(forbiddenDel.status, 403);

    const builtinDel = await adminCompanyDelete(
      new NextRequest("http://127.0.0.1:3000/api/admin/companies/AGE", {
        method: "DELETE",
        headers: { cookie: adminCookie },
      }),
      { params: Promise.resolve({ id: "AGE" }) },
    );
    assert.equal(builtinDel.status, 400);

    // 4. Execute Cascade Delete as Admin
    const delRes = await adminCompanyDelete(
      new NextRequest(
        `http://127.0.0.1:3000/api/admin/companies/${companyCode}`,
        { method: "DELETE", headers: { cookie: adminCookie } },
      ),
      { params: Promise.resolve({ id: companyCode }) },
    );
    assert.equal(delRes.status, 200);
    const delData = await delRes.json();
    assert.equal(delData.ok, true);
    assert.equal(delData.deletedId, companyCode);
    assert.equal(delData.summary.deletedCoursesCount, 1);
    assert.equal(delData.summary.updatedSharedCoursesCount, 1);
    assert.equal(delData.summary.updatedUsersCount, 2);
    assert.equal(delData.summary.deletedProgressCount, 1);
    assert.equal(delData.summary.deletedFilesCount, 4);

    // 5. Verify DB state after cascade delete
    assert.equal(await companyExistsInSystem(companyCode), false);
    assert.equal(
      store.courses.some((c) => c.id === exclusiveCourseId),
      false,
    );
    const remainingShared = store.courses.find(
      (c) => c.id === sharedCourseId,
    ) as any;
    assert.ok(remainingShared);
    assert.equal(remainingShared.company, "AGE");
    assert.deepEqual(remainingShared.companyIds, ["AGE"]);

    assert.equal(
      store.progress.some((p) => p.courseId === exclusiveCourseId),
      false,
    );
    assert.equal(
      store.videoProgress.some((v) => v.courseId === exclusiveCourseId),
      false,
    );
    assert.equal(
      (store.pdfProgress || []).some((p) => p.courseId === exclusiveCourseId),
      false,
    );

    const updatedOnlyUser = store.users.find((u) => u.id === userOnlyDelcoId);
    assert.equal(updatedOnlyUser?.company, undefined);
    assert.equal(updatedOnlyUser?.companyId, undefined);
    assert.deepEqual(updatedOnlyUser?.allowedCompanies, []);
    assert.deepEqual(updatedOnlyUser?.assignedCourses, []);

    const updatedMultiUser = store.users.find((u) => u.id === userMultiCompId);
    assert.equal(updatedMultiUser?.company, undefined);
    assert.deepEqual(updatedMultiUser?.allowedCompanies, ["AGE"]);
    assert.deepEqual(updatedMultiUser?.assignedCourses, [sharedCourseId]);

    // 6. Verify Disk Cleanup: exclusive files deleted, shared file PRESERVED!
    await assert.rejects(access(logoDisk));
    await assert.rejects(access(coverDisk));
    await assert.rejects(access(exclusiveVideoDisk));
    await assert.rejects(access(exclusivePdfDisk));
    await access(sharedVideoDisk); // must still exist!

    // 7. Verify Company Existence Guards return 404 COMPANY_DELETED (never Dashboard data)
    const staleUserCookie = `aag_session=${encodeURIComponent(
      signSession(userOnlyDelcoId, "employee", companyCode),
    )}`;

    const sessionRes = await apiGet(
      new NextRequest(
        `http://127.0.0.1:3000/api/auth/session?bootstrap=1&company=${companyCode}`,
        { headers: { cookie: staleUserCookie } },
      ),
      { params: Promise.resolve({ path: ["auth", "session"] }) },
    );
    assert.equal(sessionRes.status, 404);
    const sessionBody = await sessionRes.json();
    assert.equal(sessionBody.code, "COMPANY_DELETED");
    assert.equal(sessionBody.deletedCompany, companyCode);
    assert.equal(sessionBody.courses, undefined);

    const coursesRes = await apiGet(
      new NextRequest(
        `http://127.0.0.1:3000/api/courses?company=${companyCode}`,
        { headers: { cookie: staleUserCookie } },
      ),
      { params: Promise.resolve({ path: ["courses"] }) },
    );
    assert.equal(coursesRes.status, 404);
    const coursesBody = await coursesRes.json();
    assert.equal(coursesBody.code, "COMPANY_DELETED");
    assert.equal(coursesBody.courses, undefined);

    const adminCoursesRes = await apiGet(
      new NextRequest(
        `http://127.0.0.1:3000/api/admin/courses?company=${companyCode}`,
        { headers: { cookie: adminCookie } },
      ),
      { params: Promise.resolve({ path: ["admin", "courses"] }) },
    );
    assert.equal(adminCoursesRes.status, 404);
    assert.equal((await adminCoursesRes.json()).code, "COMPANY_DELETED");

    // 8. DELETE /api/user/select-company clears stale company from session cookie
    const clearRes = await clearActiveCompanyDelete(
      new NextRequest("http://127.0.0.1:3000/api/user/select-company", {
        method: "DELETE",
        headers: { cookie: staleUserCookie },
      }),
    );
    assert.equal(clearRes.status, 200);
    const clearData = await clearRes.json();
    assert.equal(readSessionPayload(clearData.token)?.hasCompany, false);
  } finally {
    store.courses.splice(initialCourseCount);
    store.users.splice(initialUserCount);
    store.progress.splice(initialProgressCount);
    store.videoProgress.splice(initialVideoProgCount);
    store.pdfProgress?.splice(initialPdfProgCount);
    for (const p of [
      logoDisk,
      coverDisk,
      exclusiveVideoDisk,
      sharedVideoDisk,
      exclusivePdfDisk,
    ]) {
      await unlink(p).catch(() => {});
    }
  }
});
