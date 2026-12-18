import type { PdfProgress } from "./types.ts";

/** เวลาขั้นต่ำที่ต้องนับถอยหลังต่อหน้าหลังเลื่อนอ่านสุดหน้า (20 วินาทีต่อหน้า) */
export const PAGE_REQUIRED_SECONDS = 20;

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

/**
 * ตรวจสอบว่าผู้เรียนเลื่อนกล่องอ่านเอกสาร PDF ลงมาถึงขอบล่างสุดแล้วหรือไม่ (เผื่อระยะ thresholdPx ค่าเริ่มต้น 24px)
 */
export function isScrolledToBottom(
  scrollTop: number,
  clientHeight: number,
  scrollHeight: number,
  thresholdPx = 24,
): boolean {
  if (
    !Number.isFinite(scrollTop) ||
    !Number.isFinite(clientHeight) ||
    !Number.isFinite(scrollHeight) ||
    clientHeight <= 0 ||
    scrollHeight <= 0
  ) {
    return false;
  }
  return scrollTop + clientHeight >= scrollHeight - Math.max(0, thresholdPx);
}

/**
 * กรณีพิเศษ: เอกสารสั้นมากจนไม่มี Scrollbar แนวตั้ง (scrollHeight <= clientHeight)
 */
export function hasNoVerticalOverflow(
  clientHeight: number,
  scrollHeight: number,
  tolerancePx = 2,
): boolean {
  if (
    !Number.isFinite(clientHeight) ||
    !Number.isFinite(scrollHeight) ||
    clientHeight <= 0 ||
    scrollHeight <= 0
  ) {
    return false;
  }
  return scrollHeight <= clientHeight + Math.max(0, tolerancePx);
}

/**
 * คำนวณเวลาอ่านขั้นต่ำต่อหน้า (วินาที) สำหรับโหมดอ่านทีละหน้า (5–10 วินาทีต่อหน้า)
 * หารเฉลี่ยจากระยะเวลาบทเรียน (durationMinutes * 60 / totalPages) แล้วจำกัดให้อยู่ในช่วง 5–10 วินาที
 */
export function calculatePerPageReadSeconds(
  durationMinutes: number,
  totalPages: number,
): number {
  if (!Number.isFinite(totalPages) || totalPages <= 0) return 6;
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) return 5;
  const perPage = Math.round((durationMinutes * 60) / totalPages);
  return Math.max(5, Math.min(10, perPage));
}

/**
 * คำนวณเวลาขั้นต่ำ (วินาที) ที่ต้องนับหลังผู้เรียนเลื่อนอ่านเอกสาร PDF จนสุดหน้า
 * - หากไม่ได้กำหนดระยะเวลาบทเรียน (durationMinutes <= 0) คืนค่า 0 เพื่อปลดล็อกทันทีเมื่อเลื่อนสุดหน้า
 * - หากมีการกำหนดระยะเวลา ใช้เกณฑ์ 5–20 วินาทีตามสัดส่วนความยาวบทเรียนและจำนวนหน้า
 */
export function calculatePdfBottomReadSeconds(
  durationMinutes: number,
  totalPages: number,
): number {
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    return 0;
  }
  return calculateMinDwellSeconds(durationMinutes, totalPages);
}

/**
 * แปลงลิงก์ไฟล์ PDF ทั้ง Local/Uploads และ URL ภายนอกให้เรียกผ่าน /api/pdfs/proxy
 * เพื่อเลี่ยงปัญหา CORS และรองรับไฟล์ที่เพิ่งอัปโหลดในโหมด Next.js Production
 */
export function buildPdfProxyFetchUrl(pdfUrl: string): string {
  const clean = String(pdfUrl || "").trim();
  if (!clean) return "";
  if (clean.startsWith("/api/pdfs/proxy?")) return clean;
  return `/api/pdfs/proxy?url=${encodeURIComponent(clean)}`;
}
