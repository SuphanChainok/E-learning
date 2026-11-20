"use client";

import { useState, useEffect, useCallback } from "react";
import {
  FileText,
  CheckCircle2,
  Clock,
  BookOpen,
  Sparkles,
  Lock,
} from "lucide-react";
import { formatFileSize, type PdfProgress } from "../../lib/types";
import { getMaxUnlockedPage } from "../../lib/pdf-progress";
import PdfReaderModal, {
  type PdfReaderProgressPayload,
} from "../modals/PdfReaderModal";

export interface PdfLessonViewerProps {
  courseId: string;
  lessonId: string;
  pdfUrl: string;
  title: string;
  fileName?: string;
  fileSize?: number;
  minutes: number;
  isCompleted: boolean;
  busy?: boolean;
  initialProgress?: PdfProgress;
  onProgress?: (progress: PdfProgress) => void;
  onReaderOpenChange?: (isOpen: boolean) => void;
  onMarkCompleted?: () => void | Promise<void>;
}

export default function PdfLessonViewer({
  courseId,
  lessonId,
  pdfUrl,
  title,
  fileName,
  fileSize,
  minutes,
  isCompleted,
  initialProgress,
  onProgress,
  onReaderOpenChange,
}: PdfLessonViewerProps) {
  const [readerOpen, setReaderOpen] = useState(false);
  const [completedPages, setCompletedPages] = useState<number[]>(
    initialProgress?.completedPages ?? [],
  );
  const [lastPage, setLastPage] = useState<number>(
    initialProgress?.lastPage ?? 1,
  );
  const [totalPages, setTotalPages] = useState<number>(
    initialProgress?.totalPages ?? 0,
  );
  const [progressPercent, setProgressPercent] = useState<number>(
    isCompleted ? 100 : (initialProgress?.progressPercent ?? 0),
  );
  const [syncError, setSyncError] = useState<string | null>(null);

  // แจ้ง Parent เมื่อเปิด/ปิดหน้าต่างอ่าน PDF เพื่อหน่วงเวลาเด้งแบบทดสอบหลังเรียนให้รอจนปิดหน้าต่างอ่านก่อน
  useEffect(() => {
    onReaderOpenChange?.(readerOpen);
  }, [readerOpen, onReaderOpenChange]);

  // ปิด Modal เฉพาะเมื่อเปลี่ยนไปยังบทเรียนอื่นเท่านั้น (ห้ามปิดเมื่ออัปเดตความคืบหน้าของบทเรียนเดิม)
  useEffect(() => {
    setReaderOpen(false);
    setSyncError(null);
  }, [courseId, lessonId, pdfUrl]);

  // ซิงก์สถานะความคืบหน้าจากเซิร์ฟเวอร์โดยไม่ปิดหน้าต่างอ่านเอกสาร
  useEffect(() => {
    if (initialProgress) {
      setCompletedPages(initialProgress.completedPages ?? []);
      setLastPage(initialProgress.lastPage ?? 1);
      setTotalPages(initialProgress.totalPages ?? 0);
      setProgressPercent(
        isCompleted ? 100 : (initialProgress.progressPercent ?? 0),
      );
    } else {
      setCompletedPages([]);
      setLastPage(1);
      setTotalPages(0);
      setProgressPercent(isCompleted ? 100 : 0);
    }
  }, [
    courseId,
    lessonId,
    isCompleted,
    initialProgress?.revision,
    initialProgress?.progressPercent,
    initialProgress?.lastPage,
    initialProgress?.totalPages,
  ]);

  const handleCloseReader = useCallback(() => {
    setReaderOpen(false);
  }, []);

  // ยิง API บันทึกความคืบหน้าการอ่าน PDF (completedPages, lastPage, totalPages, progressPercent) ลง MongoDB
  const handleSavePdfProgress = useCallback(
    async (payload: PdfReaderProgressPayload) => {
      setCompletedPages(payload.completedPages);
      setLastPage(payload.lastPage);
      setTotalPages(payload.totalPages);
      setProgressPercent(payload.progressPercent);
      setSyncError(null);

      try {
        const token =
          typeof window !== "undefined"
            ? window.localStorage.getItem("aag_auth_token") || ""
            : "";
        const res = await fetch("/api/progress", {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            "bypass-tunnel-reminder": "true",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            courseId,
            lessonId,
            completedPages: payload.completedPages,
            lastPage: payload.lastPage,
            totalPages: payload.totalPages,
            progressPercent: payload.progressPercent,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "ไม่สามารถบันทึกความคืบหน้าการอ่านได้");
        }
        if (data.pdfProgress) {
          setCompletedPages(data.pdfProgress.completedPages ?? payload.completedPages);
          setLastPage(data.pdfProgress.lastPage ?? payload.lastPage);
          setTotalPages(data.pdfProgress.totalPages ?? payload.totalPages);
          setProgressPercent(
            data.pdfProgress.progressPercent ?? payload.progressPercent,
          );
          onProgress?.(data.pdfProgress);
        }
      } catch (err) {
        setSyncError(
          err instanceof Error
            ? err.message
            : "ไม่สามารถซิงก์ความคืบหน้ากับเซิร์ฟเวอร์ได้",
        );
      }
    },
    [courseId, lessonId, onProgress],
  );

  const displayPercent = isCompleted ? 100 : progressPercent;
  const hasReadAllPages =
    isCompleted || (totalPages > 0 && displayPercent >= 100);
  const displayFileName =
    fileName || pdfUrl.split("/").pop() || `${title || "เอกสารบทเรียน"}.pdf`;
  const formattedSize = formatFileSize(fileSize);

  // คำนวณหน้าสำหรับปุ่ม "อ่านต่อจากหน้า X"
  const maxUnlocked =
    totalPages > 0 ? getMaxUnlockedPage(completedPages, totalPages) : 1;
  const resumePage =
    totalPages > 0
      ? completedPages.includes(lastPage) && lastPage < totalPages
        ? Math.min(maxUnlocked, lastPage + 1)
        : Math.max(1, Math.min(maxUnlocked, lastPage))
      : Math.max(1, lastPage);
  const hasPartialProgress =
    !isCompleted &&
    displayPercent < 100 &&
    (completedPages.length > 0 || lastPage > 1);

  const primaryButtonLabel = hasReadAllPages
    ? "เปิดทบทวนเอกสาร PDF"
    : hasPartialProgress
      ? `อ่านต่อจากหน้า ${resumePage}`
      : "เปิดอ่านเอกสาร PDF";

  return (
    <div className="rounded-2xl overflow-hidden shadow-md bg-white border border-gray-200/90">
      {/* =================================================================
          1. แถบด้านบน (Top Header Bar): ไอคอน PDF, Badge, ชื่อไฟล์, ขนาดไฟล์ และเวลาอ่าน
         ================================================================= */}
      <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-gray-100 bg-emerald-50/30">
        <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200/80 flex items-center justify-center shrink-0 shadow-2xs">
          <FileText size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/70 text-[10px] font-bold uppercase tracking-wider shrink-0">
              PDF
            </span>
            <h3
              className="m-0 text-xs sm:text-sm font-bold text-gray-900 truncate"
              title={displayFileName}
            >
              {displayFileName}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500 mt-0.5">
            {formattedSize && (
              <>
                <span>ขนาด {formattedSize}</span>
                <span>•</span>
              </>
            )}
            <span className="inline-flex items-center gap-1">
              <Clock size={11} className="text-emerald-600 shrink-0" />
              เวลาอ่านโดยประมาณ {minutes} นาที
            </span>
          </div>
        </div>
      </div>

      {/* =================================================================
          2. การ์ดเอกสารตรงกลาง พร้อมแถบความคืบหน้า (Progress Bar) และปุ่มเปิดอ่าน
         ================================================================= */}
      <div className="bg-gray-50/70 py-8 sm:py-12 px-4 flex items-center justify-center min-h-[380px] sm:min-h-[420px]">
        <div className="w-full max-w-md mx-auto bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sm:p-8 text-center flex flex-col items-center">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200/80 flex items-center justify-center mb-4 shadow-2xs">
            <FileText size={30} />
          </div>

          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[11px] font-bold mb-2">
            เอกสารประกอบบทเรียน (PDF)
          </span>

          <h4 className="m-0 text-base sm:text-lg font-bold text-gray-900 line-clamp-2 leading-snug">
            {title}
          </h4>

          <p
            className="m-0 mt-1.5 text-xs sm:text-sm text-gray-500 truncate max-w-full"
            style={{ lineHeight: 1.45 }}
            title={displayFileName}
          >
            {displayFileName}
            {formattedSize ? ` (${formattedSize})` : ""}
          </p>

          {/* แถบความคืบหน้าการอ่านเอกสาร (Progress Bar) */}
          <div className="w-full mt-5 p-3.5 rounded-xl bg-gray-50/90 border border-gray-100 text-left space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-gray-700">
                ความคืบหน้าการอ่าน
              </span>
              <span
                className={`font-bold tabular-nums ${
                  displayPercent >= 100 ? "text-emerald-700" : "text-emerald-600"
                }`}
              >
                {totalPages > 0
                  ? `อ่านแล้ว ${displayPercent}% (หน้า ${completedPages.length} จาก ${totalPages})`
                  : isCompleted
                    ? "อ่านแล้ว 100%"
                    : "อ่านแล้ว 0%"}
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-gray-200/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${displayPercent}%` }}
              />
            </div>

            {syncError && (
              <p className="m-0 text-[11px] text-rose-600 font-medium">
                {syncError}
              </p>
            )}
          </div>

          <div className="w-full mt-5 space-y-2.5">
            <button
              type="button"
              onClick={() => setReaderOpen(true)}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <BookOpen size={16} />
              <span>{primaryButtonLabel}</span>
            </button>

            <div className="inline-flex items-center justify-center gap-1.5 text-[11px] text-gray-500 pt-1">
              <Lock size={12} className="text-emerald-600 shrink-0" />
              <span>โหมดอ่านอย่างเดียว · ไม่อนุญาตให้ดาวน์โหลดเอกสาร</span>
            </div>
          </div>
        </div>
      </div>

      {/* In-App Full-Screen PDF Reader Modal พร้อม Anti-Cheating 4 ชั้น */}
      <PdfReaderModal
        isOpen={readerOpen}
        onClose={handleCloseReader}
        pdfUrl={pdfUrl}
        title={title}
        fileName={displayFileName}
        fileSize={fileSize}
        durationMinutes={minutes}
        initialCompletedPages={completedPages}
        initialLastPage={resumePage}
        onSaveProgress={handleSavePdfProgress}
      />

      {/* =================================================================
          3. แถบสถานะความคืบหน้าด้านล่าง (บันทึกเรียนจบอัตโนมัติทันทีเมื่ออ่านครบ 100% โดยไม่ต้องกดปุ่ม)
         ================================================================= */}
      <div className="px-4 py-3 bg-emerald-50/40 border-t border-emerald-100/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-gray-600">
          {hasReadAllPages ? (
            <Sparkles size={15} className="text-emerald-600 shrink-0" />
          ) : (
            <Clock size={14} className="text-emerald-600 shrink-0" />
          )}
          <span>
            {hasReadAllPages
              ? "ระบบบันทึกสถานะอ่านจบอัตโนมัติครบ 100% เรียบร้อยแล้ว"
              : "ระบบจะขึ้นเครื่องหมายอ่านจบ (100%) ให้อัตโนมัติทันทีเมื่อเปิดอ่านครบทุกหน้า"}
          </span>
        </div>

        <div className="shrink-0 flex items-center justify-end">
          {hasReadAllPages ? (
            <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-100/90 text-emerald-800 border border-emerald-300/80 text-xs font-bold">
              <CheckCircle2 size={15} className="text-emerald-700" />
              <span>อ่านจบแล้ว ✓ (100%)</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-gray-600 border border-gray-200 text-xs font-semibold tabular-nums">
              <Clock size={14} className="text-emerald-600" />
              <span>กำลังศึกษา · อ่านแล้ว {displayPercent}%</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
