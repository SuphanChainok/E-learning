import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
  calculateMinDwellSeconds,
  getMaxUnlockedPage,
  updatePdfProgress,
} from "../lib/pdf-progress.ts";
import { courseProgress } from "../lib/course-progress.ts";
import { mutateCourse } from "../lib/store.ts";
import { signSession } from "../lib/security.ts";
import { GET as apiGET, POST as apiPOST } from "../app/api/[...path]/route.ts";

test("calculateMinDwellSeconds clamps between 5 and 20 seconds per page", () => {
  assert.equal(calculateMinDwellSeconds(1, 30), 5); // 2s -> clamped to 5s
  assert.equal(calculateMinDwellSeconds(10, 5), 20); // 120s -> clamped to 20s
  assert.equal(calculateMinDwellSeconds(1, 6), 10); // 60/6 = 10s
  assert.equal(calculateMinDwellSeconds(5, 0), 8); // fallback 8s
});

test("getMaxUnlockedPage and updatePdfProgress block page skipping and merge monotonically", () => {
  assert.equal(getMaxUnlockedPage([], 5), 1);
  assert.equal(getMaxUnlockedPage([1, 2], 5), 3);
  assert.equal(getMaxUnlockedPage([1, 2, 3, 4, 5], 5), 5);

  // Attempting to skip straight to page 5 from scratch must be blocked
  const skipped = updatePdfProgress(
    undefined,
    [1, 5],
    5,
    5,
    "u1",
    "c1",
    "l1",
  );
  assert.deepEqual(skipped.completedPages, [1]);
  assert.equal(skipped.lastPage, 2); // clamped to maxUnlockedPage = 2
  assert.equal(skipped.progressPercent, 20);
  assert.equal(skipped.completed, false);

  // Sequential reading merges monotonically across devices
  const step2 = updatePdfProgress(
    skipped,
    [2, 3],
    3,
    5,
    "u1",
    "c1",
    "l1",
  );
  assert.deepEqual(step2.completedPages, [1, 2, 3]);
  assert.equal(step2.lastPage, 3);
  assert.equal(step2.progressPercent, 60);
  assert.equal(step2.completed, false);
});

test("POST /api/progress enforces PDF 100% reading before completion and persists progress", async () => {
  const courseId = `pdf-test-course-${Date.now()}`;
  const lessonId = "pdf-lesson-1";
  const adminToken = signSession("demo-admin", "admin");

  await mutateCourse(courseId, {
    title: "หลักสูตรเอกสาร PDF ทดสอบ",
    subtitle: "Test PDF Course",
    category: "ความปลอดภัย",
    company: "AGE",
    companyId: "AGE",
    description: "ทดสอบบันทึกความคืบหน้า PDF",
    instructor: "AGE Academy",
    duration: 5,
    color: "mint",
    icon: "spark",
    level: "ทุกระดับ",
    targetRole: "all",
    lessons: [
      {
        id: lessonId,
        title: "เอกสารคู่มือความปลอดภัย",
        content: "ศึกษาเอกสาร PDF",
        minutes: 5,
        type: "pdf",
        videoUrl: "",
        pdfUrl: "/pdfs/test-manual.pdf",
        fileName: "test-manual.pdf",
      },
    ],
    quiz: {
      question: "คำถามทดสอบ?",
      options: ["ก", "ข", "ค"],
      answer: 0,
    },
  });

  try {
    // 1. Trying to mark completed before reading PDF must fail with HTTP 400
    const earlyReq = new NextRequest("http://127.0.0.1:3000/api/progress", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: `aag_session=${adminToken}`,
      },
      body: JSON.stringify({ courseId, lessonId }),
    });
    const earlyRes = await apiPOST(earlyReq, {
      params: Promise.resolve({ path: ["progress"] }),
    });
    assert.equal(earlyRes.status, 400);

    // 2. Save partial PDF reading (pages 1 & 2 of 5 -> 40%)
    const partialReq = new NextRequest("http://127.0.0.1:3000/api/progress", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: `aag_session=${adminToken}`,
      },
      body: JSON.stringify({
        courseId,
        lessonId,
        completedPages: [1, 2],
        lastPage: 2,
        totalPages: 5,
      }),
    });
    const partialRes = await apiPOST(partialReq, {
      params: Promise.resolve({ path: ["progress"] }),
    });
    assert.equal(partialRes.status, 200);
    const partialData = await partialRes.json();
    assert.equal(partialData.pdfProgress.progressPercent, 40);
    assert.equal(partialData.pdfProgress.lastPage, 2);
    assert.equal(partialData.pdfProgress.completed, false);

    // 3. Verify GET /api/progress returns persisted pdfProgress + partial courseProgress
    const getReq = new NextRequest("http://127.0.0.1:3000/api/progress", {
      headers: { cookie: `aag_session=${adminToken}` },
    });
    const getRes = await apiGET(getReq, {
      params: Promise.resolve({ path: ["progress"] }),
    });
    assert.equal(getRes.status, 200);
    const getData = await getRes.json();
    const record = getData.progress.find(
      (p: { courseId: string }) => p.courseId === courseId,
    );
    assert.ok(record, "Progress record should exist");
    assert.equal(record.pdfProgress?.[0]?.progressPercent, 40);
    const summary = courseProgress(
      {
        id: courseId,
        title: "หลักสูตรเอกสาร PDF ทดสอบ",
        subtitle: "Test",
        category: "ความปลอดภัย",
        description: "Test",
        instructor: "AGE",
        duration: 5,
        color: "mint",
        icon: "spark",
        level: "ทุกระดับ",
        lessons: [
          {
            id: lessonId,
            title: "เอกสาร",
            content: "เนื้อหา",
            minutes: 5,
            type: "pdf",
            videoUrl: "",
            pdfUrl: "/pdfs/test-manual.pdf",
          },
        ],
        quiz: { question: "Q", options: ["A", "B", "C"] },
      },
      record,
    );
    assert.equal(summary.percent, 40);
    assert.equal(summary.complete, false);

    // 4. Complete remaining pages 3, 4, 5 -> 100% (auto-marks lesson as completed!)
    const fullPagesReq = new NextRequest("http://127.0.0.1:3000/api/progress", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: `aag_session=${adminToken}`,
      },
      body: JSON.stringify({
        courseId,
        lessonId,
        completedPages: [1, 2, 3, 4, 5],
        lastPage: 5,
        totalPages: 5,
      }),
    });
    const fullPagesRes = await apiPOST(fullPagesReq, {
      params: Promise.resolve({ path: ["progress"] }),
    });
    assert.equal(fullPagesRes.status, 200);
    const fullPagesData = await fullPagesRes.json();
    assert.equal(fullPagesData.pdfProgress.progressPercent, 100);
    assert.equal(fullPagesData.pdfProgress.completed, true);

    // 5. Verify lesson is AUTOMATICALLY marked completed in GET /api/progress without manual button click!
    const afterReq = new NextRequest("http://127.0.0.1:3000/api/progress", {
      headers: { cookie: `aag_session=${adminToken}` },
    });
    const afterRes = await apiGET(afterReq, {
      params: Promise.resolve({ path: ["progress"] }),
    });
    assert.equal(afterRes.status, 200);
    const afterData = await afterRes.json();
    const completedRecord = afterData.progress.find(
      (p: { courseId: string }) => p.courseId === courseId,
    );
    assert.ok(
      completedRecord?.completed?.includes(lessonId),
      "PDF lesson must be automatically marked completed when 100% pages are read",
    );
  } finally {
    await mutateCourse(courseId, null, true);
  }
});
