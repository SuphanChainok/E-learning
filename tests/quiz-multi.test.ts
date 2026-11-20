import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { mutateCourse, saveProgress, getProgress } from "../lib/store.ts";
import { signSession } from "../lib/security.ts";
import { POST as apiPOST } from "../app/api/[...path]/route.ts";

test("POST /api/quiz grades dynamic multi-question quizzes, returns score/total/percent, and persists pass state", async () => {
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

    // 1. Failing submission: 2 / 5 (40% < 80%)
    const failReq = new NextRequest("http://127.0.0.1:3000/api/quiz", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: `aag_session=${adminToken}`,
      },
      body: JSON.stringify({
        courseId,
        answers: [0, 1, 0, 0, 1],
      }),
    });
    const failRes = await apiPOST(failReq, {
      params: Promise.resolve({ path: ["quiz"] }),
    });
    assert.equal(failRes.status, 200);
    const failData = await failRes.json();
    assert.equal(failData.passed, false);
    assert.equal(failData.score, 2);
    assert.equal(failData.total, 5);
    assert.equal(failData.percent, 40);
    assert.equal(failData.passThreshold, 80);

    // 2. Passing submission: 4 / 5 (80% >= 80%)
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
