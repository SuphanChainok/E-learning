import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
  extractGoogleDriveFileId,
  getGoogleDriveEmbedUrl,
  isGoogleDriveVideoUrl,
} from "../lib/video-url.ts";
import { courseProgress, normalizeProgress } from "../lib/course-progress.ts";
import { signSession, validateCourse } from "../lib/security.ts";
import { memory } from "../lib/store.ts";
import { POST as apiPost } from "../app/api/[...path]/route.ts";
import type { Course, Progress } from "../lib/types.ts";

test("Google Drive URL parser extracts file IDs from all common formats and ignores regular videos", () => {
  const fileId = "1AbCdEfGhIjKlMnOpQrStUvWxYz";
  const expectedPreview = `https://drive.google.com/file/d/${fileId}/preview`;

  assert.equal(
    getGoogleDriveEmbedUrl(
      `https://drive.google.com/file/d/${fileId}/view?usp=sharing`,
    ),
    expectedPreview,
  );
  assert.equal(
    getGoogleDriveEmbedUrl(
      `https://drive.google.com/file/u/0/d/${fileId}/view`,
    ),
    expectedPreview,
  );
  assert.equal(
    getGoogleDriveEmbedUrl(`https://drive.google.com/open?id=${fileId}`),
    expectedPreview,
  );
  assert.equal(
    getGoogleDriveEmbedUrl(
      `https://drive.google.com/uc?id=${fileId}&export=download`,
    ),
    expectedPreview,
  );
  assert.equal(
    getGoogleDriveEmbedUrl(`https://drive.google.com/file/d/${fileId}/preview`),
    expectedPreview,
  );
  assert.equal(
    extractGoogleDriveFileId(
      `https://docs.google.com/file/d/${fileId}/edit`,
    ),
    fileId,
  );

  // Regular video URLs must stay false/null so <video> is preserved
  assert.equal(isGoogleDriveVideoUrl("/videos/learning-demo.mp4"), false);
  assert.equal(isGoogleDriveVideoUrl("/api/videos/upload-123.mp4"), false);
  assert.equal(
    isGoogleDriveVideoUrl("https://cdn.example.com/video.webm"),
    false,
  );
  assert.equal(getGoogleDriveEmbedUrl("https://drive.google.com/drive/my-drive"), null);
});

test("validateCourse, normalizeProgress, and POST /api/progress support manual completion for Google Drive video lessons", async () => {
  const gdriveUrl =
    "https://drive.google.com/file/d/1XyZ9876543210AbCdEfGh/view?usp=sharing";

  // 1. validateCourse accepts Google Drive URL without requiring videoDurationSeconds
  const validated = validateCourse({
    title: "Google Drive Training Course",
    description: "คอร์สทดสอบวิดีโอจาก Google Drive",
    category: "พัฒนาตนเอง",
    company: "AGE",
    instructor: "AGE Academy",
    lessons: [
      {
        id: "gd-lesson-1",
        title: "บทเรียน Google Drive",
        content: "ศึกษาจากวิดีโอด้านบน",
        minutes: 8,
        videoUrl: gdriveUrl,
      },
    ],
    quiz: {
      question: "คำถามทดสอบหลังเรียน?",
      options: ["ตัวเลือก 1", "ตัวเลือก 2"],
      answer: 0,
    },
  });
  assert.equal(validated.lessons[0].videoUrl, gdriveUrl);
  assert.equal(validated.lessons[0].videoDurationSeconds, 480);

  // 2. normalizeProgress and courseProgress honor completed[] for Google Drive lessons
  const mockCourse: Course = {
    id: "gdrive-test-course",
    ...validated,
  };
  const incompleteProgress: Progress = {
    userId: "demo-learner",
    courseId: mockCourse.id,
    completed: [],
    passed: false,
  };
  assert.equal(courseProgress(mockCourse, incompleteProgress).percent, 0);
  assert.equal(courseProgress(mockCourse, incompleteProgress).complete, false);

  const completedProgress: Progress = {
    userId: "demo-learner",
    courseId: mockCourse.id,
    completed: ["gd-lesson-1"],
    passed: false,
  };
  const normalized = normalizeProgress(mockCourse, completedProgress);
  assert.deepEqual(normalized.completed, ["gd-lesson-1"]);
  assert.equal(courseProgress(mockCourse, normalized).percent, 100);
  assert.equal(courseProgress(mockCourse, normalized).complete, true);

  // 3. End-to-end POST /api/progress + POST /api/quiz for Google Drive lesson
  const store = memory();
  store.courses.push(mockCourse);
  const learnerCookie = `aag_session=${encodeURIComponent(signSession("demo-learner", "employee", "AGE"))}`;

  try {
    const progRes = await apiPost(
      new NextRequest("http://127.0.0.1:3000/api/progress", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: learnerCookie,
        },
        body: JSON.stringify({
          courseId: mockCourse.id,
          lessonId: "gd-lesson-1",
        }),
      }),
      { params: Promise.resolve({ path: ["progress"] }) },
    );
    assert.equal(progRes.status, 200);
    const progData = await progRes.json();
    assert.equal(progData.ok, true);

    // Learner can now take and pass the quiz
    const quizRes = await apiPost(
      new NextRequest("http://127.0.0.1:3000/api/quiz", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: learnerCookie,
        },
        body: JSON.stringify({
          courseId: mockCourse.id,
          answers: [0],
        }),
      }),
      { params: Promise.resolve({ path: ["quiz"] }) },
    );
    assert.equal(quizRes.status, 200);
    const quizData = await quizRes.json();
    assert.equal(quizData.passed, true);
  } finally {
    const cIdx = store.courses.findIndex((c) => c.id === mockCourse.id);
    if (cIdx >= 0) store.courses.splice(cIdx, 1);
    const pIdx = store.progress.findIndex(
      (p) => p.userId === "demo-learner" && p.courseId === mockCourse.id,
    );
    if (pIdx >= 0) store.progress.splice(pIdx, 1);
  }
});
