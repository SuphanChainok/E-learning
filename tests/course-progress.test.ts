import test from "node:test";
import assert from "node:assert/strict";
import {
  courseHasQuiz,
  courseProgress,
  isCourseCompleted,
  normalizeProgress,
} from "../lib/course-progress.ts";
import type { PublicCourse, Progress } from "../lib/types";

const course = {
  lessons: [
    { id: "a", minutes: 1, videoUrl: "/a.mp4", videoDurationSeconds: 60 },
    { id: "b", minutes: 3, videoUrl: "/b.mp4", videoDurationSeconds: 180 },
  ],
} as PublicCourse;
test("course percentage includes partial viewing weighted by duration", () => {
  const progress = {
    completed: ["a"],
    videoProgress: [
      { lessonId: "a", maxWatchedTime: 60 },
      { lessonId: "b", maxWatchedTime: 60 },
    ],
  } as Progress;
  assert.deepEqual(courseProgress(course, progress), {
    seconds: 120,
    percent: 50,
    complete: false,
  });
  progress.videoProgress![1].maxWatchedTime = 180;
  assert.deepEqual(courseProgress(course, progress), {
    seconds: 240,
    percent: 100,
    complete: true,
  });
});
test("empty course and unwatched lessons do not count as complete", () => {
  assert.equal(courseProgress(course).percent, 0);
  assert.equal(
    courseProgress({ lessons: [] } as unknown as PublicCourse).complete,
    false,
  );
});

test("old text completions cannot unlock newly attached video lessons", () => {
  const old = {
    userId: "u",
    courseId: "c",
    completed: ["a", "b"],
    passed: true,
    completedAt: "2026-01-01",
  };
  const normalized = normalizeProgress(course, old);
  assert.deepEqual(normalized.completed, []);
  assert.equal(normalized.passed, false);
  assert.equal(courseProgress(course, normalized).percent, 0);
  assert.deepEqual(
    old.completed,
    ["a", "b"],
    "Historical records must stay intact",
  );
  const partial = normalizeProgress(course, {
    ...old,
    videoProgress: [
      { lessonId: "a", maxWatchedTime: 60 },
    ] as Progress["videoProgress"],
  });
  assert.deepEqual(partial.completed, ["a"]);
  assert.equal(partial.passed, false);
});

test("PDF lesson completion at 100% automatically marks lesson done in normalizeProgress and courseProgress", () => {
  const pdfCourse = {
    lessons: [
      { id: "pdf-1", type: "pdf", minutes: 3, pdfUrl: "/uploads/pdfs/doc.pdf" },
    ],
  } as PublicCourse;

  const partialPdf: Progress = {
    userId: "u",
    courseId: "c-pdf",
    completed: [],
    passed: false,
    pdfProgress: [
      {
        userId: "u",
        courseId: "c-pdf",
        lessonId: "pdf-1",
        completedPages: [1],
        lastPage: 1,
        totalPages: 2,
        progressPercent: 50,
        completed: false,
        updatedAt: "2026-01-01T00:00:00.000Z",
        revision: 1,
      },
    ],
  };

  assert.deepEqual(normalizeProgress(pdfCourse, partialPdf).completed, []);
  assert.equal(courseProgress(pdfCourse, partialPdf).percent, 50);
  assert.equal(courseProgress(pdfCourse, partialPdf).complete, false);

  const completedPdf: Progress = {
    ...partialPdf,
    pdfProgress: [
      {
        ...partialPdf.pdfProgress![0],
        completedPages: [1, 2],
        lastPage: 2,
        progressPercent: 100,
        completed: true,
        revision: 2,
      },
    ],
  };

  const normalized = normalizeProgress(pdfCourse, completedPdf);
  assert.deepEqual(normalized.completed, ["pdf-1"]);
  assert.equal(courseProgress(pdfCourse, normalized).percent, 100);
  assert.equal(courseProgress(pdfCourse, normalized).complete, true);
});

test("isCourseCompleted treats 100% lessons without passed quiz as incomplete", () => {
  const courseWithQuiz = {
    ...course,
    quiz: { question: "คำถามวัดผล", options: ["ก", "ข"], answer: 0 },
  } as PublicCourse;

  assert.equal(courseHasQuiz(courseWithQuiz), true);
  assert.equal(courseHasQuiz(course), false);

  const lessonsDoneNoQuizAttempt: Progress = {
    userId: "u",
    courseId: "c-quiz",
    completed: ["a", "b"],
    videoProgress: [
      {
        userId: "u",
        courseId: "c-quiz",
        lessonId: "a",
        currentTime: 60,
        maxWatchedTime: 60,
        durationSeconds: 60,
        completed: true,
        updatedAt: "2026-01-01T00:00:00.000Z",
        revision: 1,
      },
      {
        userId: "u",
        courseId: "c-quiz",
        lessonId: "b",
        currentTime: 180,
        maxWatchedTime: 180,
        durationSeconds: 180,
        completed: true,
        updatedAt: "2026-01-01T00:00:00.000Z",
        revision: 1,
      },
    ],
    passed: false,
  };

  assert.equal(courseProgress(courseWithQuiz, lessonsDoneNoQuizAttempt).percent, 100);
  assert.equal(
    isCourseCompleted(courseWithQuiz, lessonsDoneNoQuizAttempt),
    false,
    "Finished lessons without passing quiz must not count as completed",
  );

  const lessonsDoneAndPassed: Progress = {
    ...lessonsDoneNoQuizAttempt,
    passed: true,
    quizScore: 1,
    quizTotal: 1,
  };
  assert.equal(isCourseCompleted(courseWithQuiz, lessonsDoneAndPassed), true);

  const incompleteLessonsWithStalePassed: Progress = {
    ...lessonsDoneAndPassed,
    videoProgress: [
      {
        userId: "u",
        courseId: "c-quiz",
        lessonId: "a",
        currentTime: 60,
        maxWatchedTime: 60,
        durationSeconds: 60,
        completed: true,
        updatedAt: "2026-01-01T00:00:00.000Z",
        revision: 1,
      },
      {
        userId: "u",
        courseId: "c-quiz",
        lessonId: "b",
        currentTime: 30,
        maxWatchedTime: 30,
        durationSeconds: 180,
        completed: false,
        updatedAt: "2026-01-01T00:00:00.000Z",
        revision: 1,
      },
    ],
  };
  assert.equal(isCourseCompleted(courseWithQuiz, incompleteLessonsWithStalePassed), false);
  assert.equal(isCourseCompleted(course, lessonsDoneNoQuizAttempt), true);
});
