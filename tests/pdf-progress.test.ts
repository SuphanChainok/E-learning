import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NextRequest } from "next/server";
import {
  PAGE_REQUIRED_SECONDS,
  buildPdfProxyFetchUrl,
  calculateMinDwellSeconds,
  calculatePdfBottomReadSeconds,
  calculatePerPageReadSeconds,
  getMaxUnlockedPage,
  hasNoVerticalOverflow,
  isScrolledToBottom,
  updatePdfProgress,
} from "../lib/pdf-progress.ts";
import { GET as pdfProxyGET } from "../app/api/pdfs/proxy/route.ts";
import { courseProgress, normalizeProgress } from "../lib/course-progress.ts";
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

    // 3. Trying to submit quiz BEFORE reading all 5 pages (currently 2/5) must be blocked with HTTP 403 Forbidden
    const earlyQuizReq = new NextRequest("http://127.0.0.1:3000/api/quiz", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: `aag_session=${adminToken}`,
      },
      body: JSON.stringify({ courseId, answers: [0] }),
    });
    const earlyQuizRes = await apiPOST(earlyQuizReq, {
      params: Promise.resolve({ path: ["quiz"] }),
    });
    assert.equal(earlyQuizRes.status, 403);

    // 4. Verify GET /api/progress returns persisted pdfProgress + partial courseProgress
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

    // 6. Submitting quiz AFTER reading 100% of PDF pages succeeds with HTTP 200
    const passQuizReq = new NextRequest("http://127.0.0.1:3000/api/quiz", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: `aag_session=${adminToken}`,
      },
      body: JSON.stringify({ courseId, answers: [0] }),
    });
    const passQuizRes = await apiPOST(passQuizReq, {
      params: Promise.resolve({ path: ["quiz"] }),
    });
    assert.equal(passQuizRes.status, 200);
    const passQuizData = await passQuizRes.json();
    assert.equal(passQuizData.passed, true);
  } finally {
    await mutateCourse(courseId, null, true);
  }
});

test("PAGE_REQUIRED_SECONDS is 20s and normalizeProgress/POST /api/quiz strictly lock incomplete multi-lesson courses with 403", async () => {
  assert.equal(PAGE_REQUIRED_SECONDS, 20);

  const courseId = `quiz-lock-course-${Date.now()}`;
  const lesson1 = "l-pdf-strict";
  const lesson2 = "l-text-2";
  const adminToken = signSession("demo-admin", "admin");

  const mockCourse = {
    id: courseId,
    title: "หลักสูตรทดสอบล็อกแบบทดสอบ",
    subtitle: "Strict Quiz Lock",
    category: "ความปลอดภัย",
    description: "ทดสอบล็อกแบบทดสอบ",
    instructor: "AGE Academy",
    duration: 10,
    color: "mint" as const,
    icon: "spark" as const,
    level: "ทุกระดับ",
    lessons: [
      {
        id: lesson1,
        title: "เอกสาร PDF",
        content: "ศึกษา PDF",
        minutes: 5,
        type: "pdf" as const,
        videoUrl: "",
        pdfUrl: "/pdfs/test-manual.pdf",
      },
      {
        id: lesson2,
        title: "บทเรียนถัดไป",
        content: "เนื้อหาบทที่ 2",
        minutes: 5,
        videoUrl: "",
      },
    ],
    quiz: {
      question: "คำถาม?",
      options: ["ถูก", "ผิด"],
      answer: 0,
    },
  };

  // Even if stale completed[] contains lesson1, incomplete pdfProgress must NOT count as completed
  const normalized = normalizeProgress(mockCourse, {
    userId: "demo-admin",
    courseId,
    completed: [lesson1, lesson2],
    pdfProgress: [
      {
        userId: "demo-admin",
        courseId,
        lessonId: lesson1,
        totalPages: 4,
        completedPages: [1, 2],
        lastPage: 2,
        progressPercent: 50,
        completed: false,
        updatedAt: new Date().toISOString(),
        revision: 1,
      },
    ],
  });
  assert.equal(normalized.completed.includes(lesson1), false);
  const summary = courseProgress(mockCourse, {
    userId: "demo-admin",
    courseId,
    completed: [lesson1, lesson2],
    pdfProgress: [
      {
        userId: "demo-admin",
        courseId,
        lessonId: lesson1,
        totalPages: 4,
        completedPages: [1, 2],
        lastPage: 2,
        progressPercent: 50,
        completed: false,
        updatedAt: new Date().toISOString(),
        revision: 1,
      },
    ],
  });
  assert.equal(summary.complete, false);

  await mutateCourse(courseId, {
    ...mockCourse,
    company: "AGE",
    companyId: "AGE",
    targetRole: "all",
  });

  try {
    // Complete ONLY lesson 2 (leaving PDF lesson 1 unread)
    const l2Res = await apiPOST(
      new NextRequest("http://127.0.0.1:3000/api/progress", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `aag_session=${adminToken}`,
        },
        body: JSON.stringify({ courseId, lessonId: lesson2 }),
      }),
      { params: Promise.resolve({ path: ["progress"] }) },
    );
    assert.equal(l2Res.status, 200);

    // Submitting quiz while lesson 1 is incomplete MUST return 403 Forbidden
    const blockedQuizRes = await apiPOST(
      new NextRequest("http://127.0.0.1:3000/api/quiz", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `aag_session=${adminToken}`,
        },
        body: JSON.stringify({ courseId, answers: [0] }),
      }),
      { params: Promise.resolve({ path: ["quiz"] }) },
    );
    assert.equal(blockedQuizRes.status, 403);
  } finally {
    await mutateCourse(courseId, null, true);
  }
});

test("PDF scroll-to-bottom, no-overflow short doc, timer seconds, and proxy URL helpers work accurately", () => {
  // Long document (scrollHeight = 2000, clientHeight = 600)
  assert.equal(isScrolledToBottom(0, 600, 2000, 24), false);
  assert.equal(isScrolledToBottom(1375, 600, 2000, 24), false); // 1975 < 1976
  assert.equal(isScrolledToBottom(1376, 600, 2000, 24), true); // within 24px of bottom
  assert.equal(isScrolledToBottom(1400, 600, 2000, 24), true); // exact bottom

  // Short document with no vertical scrollbar
  assert.equal(hasNoVerticalOverflow(600, 500), true);
  assert.equal(hasNoVerticalOverflow(600, 602), true);
  assert.equal(hasNoVerticalOverflow(600, 900), false);

  // Reading seconds per page (clamped 5-10s) and bottom read helper
  assert.equal(calculatePerPageReadSeconds(1, 30), 5); // 2s -> clamped to 5s
  assert.equal(calculatePerPageReadSeconds(1, 10), 6); // 60/10 = 6s
  assert.equal(calculatePerPageReadSeconds(5, 10), 10); // 30s -> clamped to 10s
  assert.equal(calculatePerPageReadSeconds(0, 5), 5); // fallback 5s
  assert.equal(isScrolledToBottom(1379, 600, 2000, 20), false); // 1979 < 1980
  assert.equal(isScrolledToBottom(1380, 600, 2000, 20), true); // within 20px of bottom

  assert.equal(calculatePdfBottomReadSeconds(0, 3), 0);
  assert.equal(calculatePdfBottomReadSeconds(1, 6), 10);
  assert.equal(calculatePdfBottomReadSeconds(10, 5), 20);
  assert.equal(calculatePdfBottomReadSeconds(1, 30), 5);

  // Proxy URL helper
  assert.equal(
    buildPdfProxyFetchUrl("/pdfs/guide.pdf"),
    "/api/pdfs/proxy?url=%2Fpdfs%2Fguide.pdf",
  );
  assert.equal(
    buildPdfProxyFetchUrl("https://cdn.example.com/manual.pdf"),
    "/api/pdfs/proxy?url=https%3A%2F%2Fcdn.example.com%2Fmanual.pdf",
  );
});

test("GET /api/pdfs/proxy enforces auth, streams local PDFs cleanly, and blocks private/non-HTTPS SSRF URLs", async () => {
  const adminToken = signSession("demo-admin", "admin");
  const testFile = `proxy-test-${Date.now()}.pdf`;
  const pdfDir = join(process.cwd(), "public", "pdfs");
  const pdfPath = join(pdfDir, testFile);
  const sampleBytes = Buffer.from("%PDF-1.4\n%test\n%%EOF\n", "utf8");

  await mkdir(pdfDir, { recursive: true });
  await writeFile(pdfPath, sampleBytes);

  try {
    // 1. Unauthenticated request blocked with 401
    const unauthRes = await pdfProxyGET(
      new NextRequest(
        `http://127.0.0.1:3000/api/pdfs/proxy?url=${encodeURIComponent(`/pdfs/${testFile}`)}`,
      ),
    );
    assert.equal(unauthRes.status, 401);

    // 2. Local uploaded PDF streamed cleanly with application/pdf
    const okRes = await pdfProxyGET(
      new NextRequest(
        `http://127.0.0.1:3000/api/pdfs/proxy?url=${encodeURIComponent(`/pdfs/${testFile}`)}`,
        { headers: { cookie: `aag_session=${adminToken}` } },
      ),
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get("content-type"), "application/pdf");
    const streamed = Buffer.from(await okRes.arrayBuffer());
    assert.deepEqual(streamed, sampleBytes);

    // 3. Blocks SSRF to localhost / private IP and non-HTTPS URLs
    const ssrfRes = await pdfProxyGET(
      new NextRequest(
        `http://127.0.0.1:3000/api/pdfs/proxy?url=${encodeURIComponent("https://127.0.0.1/secret.pdf")}`,
        { headers: { cookie: `aag_session=${adminToken}` } },
      ),
    );
    assert.equal(ssrfRes.status, 403);

    const httpRes = await pdfProxyGET(
      new NextRequest(
        `http://127.0.0.1:3000/api/pdfs/proxy?url=${encodeURIComponent("http://example.com/file.pdf")}`,
        { headers: { cookie: `aag_session=${adminToken}` } },
      ),
    );
    assert.equal(httpRes.status, 400);
  } finally {
    await unlink(pdfPath).catch(() => {});
  }
});
