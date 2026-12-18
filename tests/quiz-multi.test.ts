import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { mutateCourse, saveProgress, getProgress } from "../lib/store.ts";
import { signSession, validateCourse } from "../lib/security.ts";
import { POST as apiPOST } from "../app/api/[...path]/route.ts";

test("POST /api/quiz grades dynamic multi-question quizzes with default passingScore (70%), returns passingScore, and persists pass state", async () => {
  const courseId = `multi-quiz-test-${Date.now()}`;
  const adminToken = signSession("demo-admin", "admin");

  await mutateCourse(courseId, {
    title: "หลักสูตรทดสอบข้อสอบหลายข้อ",
    subtitle: "Multi Quiz",
    category: "ความปลอดภัย",
    company: "AGE",
    companyId: "AGE",
    companyCode: "AGE",
    description: "ทดสอบการตรวจข้อสอบหลายข้อ",
    instructor: "AGE Academy",
    duration: 5,
    color: "mint",
    icon: "spark",
    level: "ทุกระดับ",
    targetRole: "all",
    lessons: [
      {
        id: "l-1",
        title: "บทที่ 1",
        content: "เนื้อหา",
        minutes: 5,
        videoUrl: "",
      },
    ],
    quiz: {
      question: "ข้อ 1",
      options: ["A", "B", "C", "D"],
      answer: 0,
    },
    quizzes: [
      { question: "ข้อ 1", options: ["A", "B", "C", "D"], answer: 0 },
      { question: "ข้อ 2", options: ["A", "B", "C", "D"], answer: 1 },
      { question: "ข้อ 3", options: ["A", "B", "C", "D"], answer: 2 },
      { question: "ข้อ 4", options: ["A", "B", "C", "D"], answer: 3 },
      { question: "ข้อ 5", options: ["A", "B", "C", "D"], answer: 0 },
    ],
  });

  try {
    // Mark the single lesson completed so quiz is unlocked
    await saveProgress("demo-admin", courseId, { lessonId: "l-1" });

    // 1. Failing submission: 3 / 5 (60% < 70% default)
    const failReq = new NextRequest("http://127.0.0.1:3000/api/quiz", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: `aag_session=${adminToken}`,
      },
      body: JSON.stringify({
        courseId,
        answers: [0, 1, 2, 0, 1],
      }),
    });
    const failRes = await apiPOST(failReq, {
      params: Promise.resolve({ path: ["quiz"] }),
    });
    assert.equal(failRes.status, 200);
    const failData = await failRes.json();
    assert.equal(failData.passed, false);
    assert.equal(failData.score, 3);
    assert.equal(failData.total, 5);
    assert.equal(failData.percent, 60);
    assert.equal(failData.passingScore, 70);
    assert.equal(failData.passThreshold, 70);

    // 2. Passing submission: 4 / 5 (80% >= 70% default)
    const passReq = new NextRequest("http://127.0.0.1:3000/api/quiz", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: `aag_session=${adminToken}`,
      },
      body: JSON.stringify({
        courseId,
        answers: [0, 1, 2, 3, 2],
      }),
    });
    const passRes = await apiPOST(passReq, {
      params: Promise.resolve({ path: ["quiz"] }),
    });
    assert.equal(passRes.status, 200);
    const passData = await passRes.json();
    assert.equal(passData.passed, true);
    assert.equal(passData.score, 4);
    assert.equal(passData.total, 5);
    assert.equal(passData.percent, 80);
    assert.equal(passData.passingScore, 70);

    // 3. Verify persisted in progress
    const progressList = await getProgress("demo-admin");
    const rec = progressList.find((p) => p.courseId === courseId);
    assert.equal(rec?.passed, true);
    assert.equal(rec?.quizScore, 4);
    assert.equal(rec?.quizTotal, 5);
  } finally {
    await mutateCourse(courseId, null, true);
  }
});

test("validateCourse validates passingScore (1-100, default 70) and POST /api/quiz uses custom per-course passingScore", async () => {
  const baseInput = {
    title: "หลักสูตรทดสอบเกณฑ์คะแนนผ่าน",
    description: "ทดสอบ",
    category: "ความปลอดภัย",
    company: "AGE",
    instructor: "AGE Academy",
    lessons: [
      {
        id: "l-1",
        title: "บทที่ 1",
        content: "เนื้อหา",
        minutes: 5,
        videoUrl: "",
      },
    ],
    quiz: {
      question: "ข้อ 1",
      options: ["A", "B", "C", "D"],
      answer: 0,
    },
    quizzes: [
      { question: "ข้อ 1", options: ["A", "B", "C", "D"], answer: 0 },
      { question: "ข้อ 2", options: ["A", "B", "C", "D"], answer: 1 },
      { question: "ข้อ 3", options: ["A", "B", "C", "D"], answer: 2 },
      { question: "ข้อ 4", options: ["A", "B", "C", "D"], answer: 3 },
      { question: "ข้อ 5", options: ["A", "B", "C", "D"], answer: 0 },
    ],
  };

  // Empty / undefined / null -> default 70
  assert.equal(validateCourse({ ...baseInput }).passingScore, 70);
  assert.equal(validateCourse({ ...baseInput, passingScore: "" }).passingScore, 70);
  assert.equal(validateCourse({ ...baseInput, passingScore: null }).passingScore, 70);

  // Valid custom value
  assert.equal(validateCourse({ ...baseInput, passingScore: 90 }).passingScore, 90);
  assert.equal(validateCourse({ ...baseInput, passingScore: 1 }).passingScore, 1);
  assert.equal(validateCourse({ ...baseInput, passingScore: 100 }).passingScore, 100);

  // Out-of-range values rejected
  assert.throws(() => validateCourse({ ...baseInput, passingScore: 0 }));
  assert.throws(() => validateCourse({ ...baseInput, passingScore: -5 }));
  assert.throws(() => validateCourse({ ...baseInput, passingScore: 101 }));
  assert.throws(() => validateCourse({ ...baseInput, passingScore: "abc" }));

  // Verify custom passingScore = 90 in POST /api/quiz
  const courseId = `custom-pass-score-${Date.now()}`;
  const adminToken = signSession("demo-admin", "admin");
  await mutateCourse(courseId, validateCourse({ ...baseInput, passingScore: 90 }));

  try {
    await saveProgress("demo-admin", courseId, { lessonId: "l-1" });

    // 4 / 5 = 80% < 90% -> MUST FAIL
    const fail80Res = await apiPOST(
      new NextRequest("http://127.0.0.1:3000/api/quiz", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `aag_session=${adminToken}`,
        },
        body: JSON.stringify({ courseId, answers: [0, 1, 2, 3, 2] }),
      }),
      { params: Promise.resolve({ path: ["quiz"] }) },
    );
    assert.equal(fail80Res.status, 200);
    const fail80 = await fail80Res.json();
    assert.equal(fail80.passed, false);
    assert.equal(fail80.percent, 80);
    assert.equal(fail80.passingScore, 90);
    assert.equal(fail80.passThreshold, 90);

    // 5 / 5 = 100% >= 90% -> MUST PASS
    const pass100Res = await apiPOST(
      new NextRequest("http://127.0.0.1:3000/api/quiz", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `aag_session=${adminToken}`,
        },
        body: JSON.stringify({ courseId, answers: [0, 1, 2, 3, 0] }),
      }),
      { params: Promise.resolve({ path: ["quiz"] }) },
    );
    assert.equal(pass100Res.status, 200);
    const pass100 = await pass100Res.json();
    assert.equal(pass100.passed, true);
    assert.equal(pass100.percent, 100);
    assert.equal(pass100.passingScore, 90);
  } finally {
    await mutateCourse(courseId, null, true);
  }
});
