import type { Progress, PublicCourse } from "./types";
import { isGoogleDriveVideoUrl } from "./video-url.ts";

// Text-era completion flags must not complete a newly attached video.
// Stored history stays intact; API responses describe the current lessons.
export function normalizeProgress(
  course: PublicCourse,
  progress: Progress,
): Progress {
  const completed = course.lessons
    .filter((lesson) => {
      const isVideoLesson = lesson.type !== "pdf" && Boolean(lesson.videoUrl);
      const isGoogleDriveLesson =
        isVideoLesson && isGoogleDriveVideoUrl(lesson.videoUrl);
      const isPdfLesson =
        lesson.type === "pdf" || (!lesson.videoUrl && Boolean(lesson.pdfUrl));
      if (isGoogleDriveLesson) {
        return (
          progress.completed.includes(lesson.id) ||
          (progress.videoProgress?.find((video) => video.lessonId === lesson.id)
            ?.maxWatchedTime ?? 0) >=
            (lesson.videoDurationSeconds ?? lesson.minutes * 60)
        );
      }
      if (isVideoLesson) {
        return (
          (progress.videoProgress?.find((video) => video.lessonId === lesson.id)
            ?.maxWatchedTime ?? 0) >=
          (lesson.videoDurationSeconds ?? lesson.minutes * 60)
        );
      }
      if (isPdfLesson) {
        const pdf = progress.pdfProgress?.find((p) => p.lessonId === lesson.id);
        if (pdf) {
          return (
            pdf.completed === true &&
            pdf.totalPages > 0 &&
            pdf.completedPages.length >= pdf.totalPages
          );
        }
        return progress.completed.includes(lesson.id);
      }
      return progress.completed.includes(lesson.id);
    })
    .map((lesson) => lesson.id);
  const allCompleted =
    course.lessons.length > 0 && completed.length === course.lessons.length;
  return {
    ...progress,
    completed,
    passed: allCompleted && progress.passed === true,
    completedAt: allCompleted ? progress.completedAt : undefined,
  };
}

export function courseProgress(course: PublicCourse, progress?: Progress) {
  let total = 0;
  let watched = 0;
  let complete = course.lessons.length > 0;
  for (const lesson of course.lessons) {
    const isVideoLesson = lesson.type !== "pdf" && Boolean(lesson.videoUrl);
    const isGoogleDriveLesson =
      isVideoLesson && isGoogleDriveVideoUrl(lesson.videoUrl);
    const isPdfLesson =
      lesson.type === "pdf" || (!lesson.videoUrl && Boolean(lesson.pdfUrl));
    const duration = isVideoLesson
      ? (lesson.videoDurationSeconds ?? lesson.minutes * 60)
      : lesson.minutes * 60;
    const video = progress?.videoProgress?.find(
      (v) => v.lessonId === lesson.id,
    );
    const pdf = progress?.pdfProgress?.find((p) => p.lessonId === lesson.id);
    const done = isGoogleDriveLesson
      ? progress?.completed.includes(lesson.id) === true ||
        (video?.maxWatchedTime ?? 0) >= duration
      : isVideoLesson
        ? (video?.maxWatchedTime ?? 0) >= duration
        : isPdfLesson
          ? pdf
            ? pdf.completed === true &&
              pdf.totalPages > 0 &&
              pdf.completedPages.length >= pdf.totalPages
            : progress?.completed.includes(lesson.id) === true
          : progress?.completed.includes(lesson.id) === true;
    total += duration;
    watched += done
      ? duration
      : isVideoLesson
        ? Math.min(duration, Math.max(0, video?.maxWatchedTime ?? 0))
        : isPdfLesson && pdf
          ? Math.min(
            duration,
            Math.round(
              (duration * Math.min(99, Math.max(0, pdf.progressPercent))) /
              100,
            ),
          )
          : 0;
    complete = complete && done;
  }
  return {
    seconds: watched,
    percent: complete
      ? 100
      : total > 0
        ? Math.min(99, Math.floor((watched / total) * 100))
        : 0,
    complete,
  };
}

/** ตรวจสอบว่าคอร์สนี้มีข้อสอบวัดผลหลังเรียนหรือไม่ */
export function courseHasQuiz(
  course: Pick<PublicCourse, "quiz" | "quizzes">,
): boolean {
  if (
    Array.isArray(course.quizzes) &&
    course.quizzes.some((q) => Boolean(q?.question?.trim()))
  ) {
    return true;
  }
  return Boolean(course.quiz?.question?.trim());
}

/**
 * ตรวจสอบว่าผู้เรียนเรียนจบคอร์สอย่างสมบูรณ์แล้วหรือยัง:
 * - ต้องเรียนบทเรียนครบ 100% และหากคอร์สมีแบบทดสอบต้องสอบผ่านแล้ว (`passed === true`)
 */
export function isCourseCompleted(
  course: PublicCourse,
  progress?: Progress,
): boolean {
  const lessonsDone = courseProgress(course, progress).complete;
  if (!lessonsDone) return false;
  if (courseHasQuiz(course)) {
    return progress?.passed === true;
  }
  return true;
}
