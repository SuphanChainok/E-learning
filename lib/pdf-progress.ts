import type { PdfProgress } from "./types.ts";

/**
 * คำนวณเวลาอ่านขั้นต่ำต่อหน้า (วินาที)
 * สูตร: (durationMinutes * 60) / totalPages จำกัดขั้นต่ำ 5 วินาที และสูงสุด 20 วินาทีต่อหน้า (ค่าเริ่มต้น 8 วินาที)
 */
export function calculateMinDwellSeconds(
  durationMinutes: number,
  totalPages: number,
): number {
  if (!Number.isFinite(totalPages) || totalPages <= 0) return 8;
  const totalSec =
    Number.isFinite(durationMinutes) && durationMinutes > 0
      ? durationMinutes * 60
      : totalPages * 8;
  const perPage = Math.round(totalSec / totalPages);
  return Math.max(5, Math.min(20, perPage));
}

/**
 * หน้าสูงสุดที่ผู้เรียนสามารถเปิดดูได้ (หน้าล่าสุดที่อ่านผ่าน + 1)
 */
export function getMaxUnlockedPage(
  completedPages: number[],
  totalPages: number,
): number {
  const safeTotal = Math.max(1, Math.floor(totalPages || 1));
  const validCompleted = completedPages.filter(
    (p) => Number.isInteger(p) && p >= 1 && p <= safeTotal,
  );
  const highestCompleted =
    validCompleted.length > 0 ? Math.max(...validCompleted) : 0;
  return Math.min(safeTotal, highestCompleted + 1);
}

/**
 * รวมและตรวจสอบความคืบหน้าการอ่านเอกสาร PDF แบบ Monotonic (ไม่ลดลงเมื่อสลับอุปกรณ์ และห้ามกระโดดข้ามหน้า)
 */
export function updatePdfProgress(
  existing: PdfProgress | undefined,
  incomingCompletedPages: number[],
  incomingLastPage: number,
  incomingTotalPages: number,
  userId: string,
  courseId: string,
  lessonId: string,
): PdfProgress {
  const totalPages = Math.max(
    1,
    Math.min(
      2000,
      Math.floor(
        Number.isFinite(incomingTotalPages) && incomingTotalPages > 0
          ? incomingTotalPages
          : existing?.totalPages || 1,
      ),
    ),
  );

  // รวมรายการหน้าที่อ่านผ่านแล้วจากของเดิม (ใน DB) + ของใหม่
  const prevSet = new Set<number>(
    (existing?.completedPages ?? []).filter(
      (p) => Number.isInteger(p) && p >= 1 && p <= totalPages,
    ),
  );

  // ป้องกันการกระโดดข้ามหน้าฝั่ง Server: ยอมรับหน้าที่เพิ่มมาทีละลำดับต่อเนื่องไม่เกิน maxUnlockedPage
  const sortedIncoming = Array.from(
    new Set(
      incomingCompletedPages.filter(
        (p) => Number.isInteger(p) && p >= 1 && p <= totalPages,
      ),
    ),
  ).sort((a, b) => a - b);

  for (const page of sortedIncoming) {
    const currentMaxUnlocked = getMaxUnlockedPage(Array.from(prevSet), totalPages);
    if (page <= currentMaxUnlocked) {
      prevSet.add(page);
    }
  }

  const completedPages = Array.from(prevSet).sort((a, b) => a - b);
  const maxUnlocked = getMaxUnlockedPage(completedPages, totalPages);

  const safeLastPage = Number.isFinite(incomingLastPage)
    ? Math.max(1, Math.min(maxUnlocked, Math.floor(incomingLastPage)))
    : Math.max(1, Math.min(maxUnlocked, existing?.lastPage ?? 1));

  const progressPercent = Math.min(
    100,
    Math.round((completedPages.length / totalPages) * 100),
  );
  const completed = completedPages.length >= totalPages;

  return {
    userId,
    courseId,
    lessonId,
    completedPages,
    lastPage: safeLastPage,
    totalPages,
    progressPercent,
    completed,
    updatedAt: new Date().toISOString(),
    revision: (existing?.revision ?? 0) + 1,
  };
}
