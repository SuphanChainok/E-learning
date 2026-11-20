"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Lock,
  FileText,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  AlertTriangle,
} from "lucide-react";
import { formatFileSize } from "../../lib/types";
import {
  calculateMinDwellSeconds,
  getMaxUnlockedPage,
} from "../../lib/pdf-progress";

export interface PdfReaderProgressPayload {
  completedPages: number[];
  lastPage: number;
  totalPages: number;
  progressPercent: number;
}

export interface PdfReaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  pdfUrl: string;
  title: string;
  fileName?: string;
  fileSize?: number;
  durationMinutes: number;
  initialCompletedPages?: number[];
  initialLastPage?: number;
  onSaveProgress: (payload: PdfReaderProgressPayload) => void | Promise<void>;
}

export default function PdfReaderModal({
  isOpen,
  onClose,
  pdfUrl,
  title,
  fileName,
  fileSize,
  durationMinutes,
  initialCompletedPages = [],
  initialLastPage = 1,
  onSaveProgress,
}: PdfReaderModalProps) {
  const viewportWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onSaveProgressRef = useRef(onSaveProgress);
  onSaveProgressRef.current = onSaveProgress;

  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [totalPages, setTotalPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [completedPages, setCompletedPages] = useState<number[]>(
    initialCompletedPages,
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [armedPage, setArmedPage] = useState<number | null>(null);
  const [isFocusPaused, setIsFocusPaused] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [containerWidth, setContainerWidth] = useState(860);
  const [renderedSize, setRenderedSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [renderingPage, setRenderingPage] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Refs สำหรับอ่านค่าล่าสุดตอนปิด Modal โดยไม่ทำให้ effect รันซ้ำ
  const latestStateRef = useRef({
    completedPages: initialCompletedPages,
    currentPage: initialLastPage,
    totalPages: 0,
  });

  const displayFileName =
    fileName || pdfUrl.split("/").pop() || `${title || "เอกสารบทเรียน"}.pdf`;
  const formattedSize = formatFileSize(fileSize);

  const minDwellSeconds = calculateMinDwellSeconds(durationMinutes, totalPages);
  const maxUnlockedPage = getMaxUnlockedPage(completedPages, totalPages || 1);
  const isCurrentPageCompleted = completedPages.includes(currentPage);
  const progressPercent =
    totalPages > 0
      ? Math.min(100, Math.round((completedPages.length / totalPages) * 100))
      : 0;
  const isAllPagesCompleted =
    totalPages > 0 && completedPages.length >= totalPages;

  useEffect(() => {
    latestStateRef.current = { completedPages, currentPage, totalPages };
  }, [completedPages, currentPage, totalPages]);

  const persistProgress = useCallback(
    (nextCompleted: number[], nextLastPage: number, pagesCount: number) => {
      if (pagesCount <= 0) return;
      const uniqueSorted = Array.from(
        new Set(
          nextCompleted.filter(
            (p) => Number.isInteger(p) && p >= 1 && p <= pagesCount,
          ),
        ),
      ).sort((a, b) => a - b);
      const pct = Math.min(
        100,
        Math.round((uniqueSorted.length / pagesCount) * 100),
      );
      void onSaveProgressRef.current({
        completedPages: uniqueSorted,
        lastPage: Math.max(1, Math.min(pagesCount, nextLastPage)),
        totalPages: pagesCount,
        progressPercent: pct,
      });
    },
    [],
  );

  const handleCloseModal = useCallback(() => {
    const {
      completedPages: latestCompleted,
      currentPage: latestPage,
      totalPages: latestTotal,
    } = latestStateRef.current;
    if (latestTotal > 0) {
      persistProgress(latestCompleted, latestPage, latestTotal);
    }
    onClose();
  }, [onClose, persistProgress]);

  // 1. ป้องกันการสลับแท็บ / พับหน้าจอ (visibilitychange & window.blur) + ป้องกันคีย์ลัดบันทึก/พิมพ์
  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const updateFocusState = () => {
      const hiddenOrBlurred =
        document.hidden ||
        (typeof document.hasFocus === "function" && !document.hasFocus());
      setIsFocusPaused(hiddenOrBlurred);
    };

    const handleVisibilityChange = () => {
      setIsFocusPaused(document.hidden);
    };
    const handleBlur = () => setIsFocusPaused(true);
    const handleFocus = () => setIsFocusPaused(document.hidden);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleCloseModal();
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        ["s", "p", "u"].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    updateFocusState();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("keydown", handleKeyDown, { capture: true });

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
    };
  }, [isOpen, handleCloseModal]);

  // 2. ตรวจจับขนาดหน้าจอเพื่อปรับ Scale ของ Canvas ให้พอดีกับมือถือและคอมพิวเตอร์อัตโนมัติ
  useEffect(() => {
    if (!isOpen) return;
    const updateWidth = () => {
      if (viewportWrapRef.current) {
        setContainerWidth(viewportWrapRef.current.clientWidth || 860);
      } else {
        setContainerWidth(window.innerWidth);
      }
    };
    updateWidth();
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, [isOpen]);

  // 3. โหลดไฟล์ PDF ด้วย pdfjs-dist (ใช้งานได้บน Next.js App Router ทั้งคอมและมือถือ)
  useEffect(() => {
    if (!isOpen || !pdfUrl) return;
    let cancelled = false;
    let loadedDoc: any = null;

    async function loadPdf() {
      setLoadingDoc(true);
      setErrorMsg(null);
      setPdfDoc(null);
      setTotalPages(0);
      setZoom(1);
      setRenderedSize(null);

      try {
        const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const res = await fetch(pdfUrl, { credentials: "same-origin" });
        if (!res.ok) {
          throw new Error(`ไม่สามารถเปิดไฟล์เอกสารได้ (HTTP ${res.status})`);
        }
        const buffer = await res.arrayBuffer();
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
          cMapUrl: "/pdfjs/cmaps/",
          cMapPacked: true,
          standardFontDataUrl: "/pdfjs/standard_fonts/",
        });
        loadedDoc = await loadingTask.promise;
        if (cancelled) {
          await loadedDoc.destroy?.();
          return;
        }

        const pagesCount = Math.max(1, Number(loadedDoc.numPages) || 1);
        const validInitCompleted = Array.from(
          new Set(
            (initialCompletedPages || []).filter(
              (p) => Number.isInteger(p) && p >= 1 && p <= pagesCount,
            ),
          ),
        ).sort((a, b) => a - b);

        const unlockedMax = getMaxUnlockedPage(validInitCompleted, pagesCount);
        const startPage = Math.max(
          1,
          Math.min(unlockedMax, Math.floor(initialLastPage || 1)),
        );

        setPdfDoc(loadedDoc);
        setTotalPages(pagesCount);
        setCompletedPages(validInitCompleted);
        setCurrentPage(startPage);

        // ซิงก์จำนวนหน้าทั้งหมดทันทีเพื่อให้ Progress Bar แสดงสัดส่วนที่ถูกต้อง
        persistProgress(validInitCompleted, startPage, pagesCount);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "ไม่สามารถโหลดเอกสาร PDF ได้ กรุณาลองใหม่อีกครั้ง",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingDoc(false);
        }
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      if (loadedDoc) {
        try {
          void loadedDoc.destroy?.();
        } catch {
          // ignore
        }
      }
    };
    // โหลดเอกสารใหม่เฉพาะเมื่อเปิด Modal หรือเปลี่ยน pdfUrl
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, pdfUrl]);

  // 4. เรนเดอร์หน้าปัจจุบันทีละหน้าลงบน <canvas> (รอให้ loadingDoc = false เพื่อให้ <canvas> mount เรียบร้อยก่อน)
  useEffect(() => {
    if (!isOpen || loadingDoc || !pdfDoc || totalPages <= 0) return;
    let cancelled = false;
    let activeRenderTask: { cancel?: () => void; promise: Promise<void> } | null =
      null;

    async function renderCurrentPage() {
      if (!canvasRef.current) return;
      setRenderingPage(true);
      try {
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const maxBaseWidth = Math.max(260, Math.min(containerWidth - 28, 860));
        const fitScale = maxBaseWidth / baseViewport.width;
        const effectiveScale = Math.max(0.45, fitScale * zoom);
        const viewport = page.getViewport({ scale: effectiveScale });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        setRenderedSize({
          width: Math.floor(viewport.width),
          height: Math.floor(viewport.height),
        });

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const task = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
        });
        activeRenderTask = task;
        await task.promise;
      } catch (err: any) {
        if (err?.name !== "RenderingCancelledException" && !cancelled) {
          console.warn(`PDF page ${currentPage} render warning:`, err);
        }
      } finally {
        if (!cancelled) {
          setRenderingPage(false);
        }
      }
    }

    void renderCurrentPage();

    return () => {
      cancelled = true;
      try {
        activeRenderTask?.cancel?.();
      } catch {
        // ignore cancel error
      }
    };
  }, [isOpen, loadingDoc, pdfDoc, totalPages, currentPage, zoom, containerWidth]);

  // 5. Anti-Cheating Layer 1: ตั้งค่าตัวนับเวลาขั้นต่ำต่อหน้าสำหรับหน้าที่ยังไม่เคยผ่าน
  useEffect(() => {
    if (!isOpen || loadingDoc || Boolean(errorMsg) || totalPages <= 0) {
      setArmedPage(null);
      setRemainingSeconds(null);
      return;
    }
    if (completedPages.includes(currentPage)) {
      setArmedPage(currentPage);
      setRemainingSeconds(0);
      return;
    }
    setArmedPage(currentPage);
    setRemainingSeconds(minDwellSeconds);
  }, [
    isOpen,
    loadingDoc,
    errorMsg,
    totalPages,
    currentPage,
    minDwellSeconds,
    // ไม่ใส่ completedPages เพื่อให้เริ่มจับเวลาเฉพาะตอนเข้าหน้าใหม่ที่ยังไม่ผ่าน
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ]);

  // นับถอยหลังทีละ 1 วินาที (หยุดทันทีเมื่อ isFocusPaused = true และไม่เปลี่ยนหน้าอัตโนมัติ)
  useEffect(() => {
    if (
      !isOpen ||
      loadingDoc ||
      Boolean(errorMsg) ||
      totalPages <= 0 ||
      isCurrentPageCompleted ||
      isFocusPaused ||
      armedPage !== currentPage ||
      remainingSeconds === null ||
      remainingSeconds <= 0
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev !== null && prev > 1 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    isOpen,
    loadingDoc,
    errorMsg,
    totalPages,
    isCurrentPageCompleted,
    isFocusPaused,
    armedPage,
    currentPage,
    remainingSeconds,
  ]);

  // เมื่อเวลาถอยหลังครบ 0 วินาทีจริง (armedPage === currentPage): ปลดล็อกและบันทึกว่าผ่านหน้านั้นแล้ว (Manual Advance)
  useEffect(() => {
    if (
      !isOpen ||
      loadingDoc ||
      Boolean(errorMsg) ||
      totalPages <= 0 ||
      isFocusPaused ||
      armedPage !== currentPage ||
      remainingSeconds !== 0 ||
      completedPages.includes(currentPage)
    ) {
      return;
    }

    const nextCompleted = Array.from(
      new Set([...completedPages, currentPage]),
    ).sort((a, b) => a - b);
    setCompletedPages(nextCompleted);
    persistProgress(nextCompleted, currentPage, totalPages);
  }, [
    isOpen,
    loadingDoc,
    errorMsg,
    totalPages,
    isFocusPaused,
    armedPage,
    remainingSeconds,
    completedPages,
    currentPage,
    persistProgress,
  ]);

  // Anti-Cheating Layer 2: ห้ามกระโดดข้ามหน้าเกิน maxUnlockedPage
  const goToPage = useCallback(
    (target: number) => {
      if (totalPages <= 0) return;
      const clamped = Math.max(1, Math.min(maxUnlockedPage, target));
      if (clamped === currentPage) return;
      setArmedPage(null);
      setRemainingSeconds(null);
      setCurrentPage(clamped);
      persistProgress(completedPages, clamped, totalPages);
      if (viewportWrapRef.current) {
        viewportWrapRef.current.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [totalPages, maxUnlockedPage, currentPage, completedPages, persistProgress],
  );

  if (!isOpen || typeof document === "undefined") return null;

  const displayRemaining =
    remainingSeconds === null ? minDwellSeconds : remainingSeconds;
  const isTimerFinished =
    isCurrentPageCompleted ||
    (armedPage === currentPage && remainingSeconds === 0);
  const canGoNext =
    totalPages > 0 &&
    currentPage < totalPages &&
    isCurrentPageCompleted &&
    isTimerFinished;
  const isLastPage = totalPages > 0 && currentPage === totalPages;
  const canFinishLastPage =
    isLastPage && isAllPagesCompleted && isTimerFinished;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] bg-slate-950/95 backdrop-blur-xs flex flex-col select-none print:hidden animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label={`อ่านเอกสาร ${title}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* =================================================================
          1. Top Bar: ชื่อเอกสาร, หน้าปัจจุบัน, เปอร์เซ็นต์, ซูมเข้า-ออก และปุ่มปิด
         ================================================================= */}
      <div className="bg-slate-900 border-b border-slate-800 text-white shrink-0">
        <div className="px-3 sm:px-5 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2">
          {/* ซ้าย: ชื่อเอกสารและสถานะอ่านอย่างเดียว */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center justify-center shrink-0">
              <FileText size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="m-0 text-xs sm:text-sm font-bold text-white truncate">
                  {title || displayFileName}
                </h3>
                <span className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/25 text-[10px] font-semibold shrink-0">
                  <Lock size={10} />
                  <span>อ่านอย่างเดียว</span>
                </span>
              </div>
              <p className="m-0 text-[11px] text-slate-400 truncate">
                {displayFileName}
                {formattedSize ? ` · ${formattedSize}` : ""}
              </p>
            </div>
          </div>

          {/* กลาง/ขวา: เลขหน้า, เปอร์เซ็นต์, ซูม และปุ่มปิด */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {totalPages > 0 && (
              <>
                <span className="px-2.5 py-1 rounded-xl bg-slate-800 border border-slate-700 text-[11px] sm:text-xs font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                  หน้า {currentPage} / {totalPages}
                </span>

                <span
                  className={`px-2.5 py-1 rounded-xl border text-[11px] sm:text-xs font-bold tabular-nums whitespace-nowrap ${progressPercent >= 100
                      ? "bg-emerald-600/25 border-emerald-500/40 text-emerald-300"
                      : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                    }`}
                >
                  {progressPercent}%
                </span>
              </>
            )}

            {/* ปุ่มซูมเข้า-ออก (- / +) */}
            <div className="flex items-center gap-0.5 bg-slate-800 border border-slate-700 rounded-xl px-1 py-1">
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))
                }
                className="w-6 h-6 rounded-lg text-slate-200 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                title="ย่อหน้าเอกสาร"
                aria-label="ย่อหน้าเอกสาร"
              >
                <ZoomOut size={14} />
              </button>
              <span className="hidden sm:inline-block text-[11px] font-semibold text-slate-200 px-1.5 min-w-[40px] text-center tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))
                }
                className="w-6 h-6 rounded-lg text-slate-200 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                title="ขยายหน้าเอกสาร"
                aria-label="ขยายหน้าเอกสาร"
              >
                <ZoomIn size={14} />
              </button>
              {zoom !== 1 && (
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="w-6 h-6 rounded-lg text-slate-300 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                  title="รีเซ็ตขนาดพอดีจอ"
                  aria-label="รีเซ็ตขนาดพอดีจอ"
                >
                  <RotateCcw size={12} />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleCloseModal}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white border border-slate-700 hover:border-rose-500 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
              aria-label="ปิดหน้าต่างอ่านเอกสาร"
            >
              <X size={15} />
              <span className="hidden sm:inline">ปิด</span>
            </button>
          </div>
        </div>

        {/* แถบ Progress เส้นบางใต้ Top Bar */}
        <div className="h-1 w-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* =================================================================
          Anti-Cheating Layer 3: แถบเตือนสีส้มอ่อนเมื่อสลับแท็บ / หลุด Focus
         ================================================================= */}
      {isFocusPaused && !isCurrentPageCompleted && totalPages > 0 && (
        <div
          role="alert"
          className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-amber-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
        >
          <AlertTriangle size={16} className="text-amber-600 shrink-0" />
          <span>
            หยุดนับเวลาชั่วคราว กรุณาเปิดหน้าเอกสารนี้ค้างไว้เพื่ออ่านต่อ
          </span>
        </div>
      )}

      {/* =================================================================
          2. พื้นที่แสดงหน้าเอกสาร PDF บน <canvas> (ทีละหน้า + Anti-Download Shield)
         ================================================================= */}
      <div
        ref={viewportWrapRef}
        className="flex-1 overflow-auto bg-slate-900/95 p-3 sm:p-6 flex flex-col items-center"
        onContextMenu={(e) => e.preventDefault()}
      >
        {loadingDoc && (
          <div className="my-auto flex flex-col items-center justify-center gap-3 text-slate-300 py-12">
            <Loader2 size={32} className="animate-spin text-emerald-400" />
            <p className="m-0 text-sm font-semibold">กำลังเปิดเอกสาร PDF...</p>
            <p className="m-0 text-xs text-slate-400">
              กรุณารอสักครู่ ระบบกำลังเตรียมหน้าเอกสารสำหรับคุณ
            </p>
          </div>
        )}

        {!loadingDoc && errorMsg && (
          <div className="my-auto max-w-md w-full p-6 rounded-2xl bg-slate-800 border border-rose-500/30 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center mx-auto">
              <AlertCircle size={24} />
            </div>
            <h4 className="m-0 text-sm font-bold text-white">
              ไม่สามารถเปิดอ่านเอกสาร PDF ได้
            </h4>
            <p className="m-0 text-xs text-slate-300 leading-relaxed">
              {errorMsg}
            </p>
            <button
              type="button"
              onClick={handleCloseModal}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              กลับไปหน้าบทเรียน
            </button>
          </div>
        )}

        {!loadingDoc && !errorMsg && pdfDoc && totalPages > 0 && (
          <>
            {/* แถบตัวชี้วัดหน้าแบบกดย้อนดูได้ (เฉพาะหน้าที่ปลดล็อกแล้ว <= maxUnlockedPage ห้ามข้ามหน้า) */}
            {totalPages > 1 && totalPages <= 24 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 mb-3 sm:mb-4 max-w-3xl">
                {Array.from({ length: totalPages }, (_, idx) => {
                  const pNum = idx + 1;
                  const isDone = completedPages.includes(pNum);
                  const isCurrent = pNum === currentPage;
                  const isLocked = pNum > maxUnlockedPage;

                  return (
                    <button
                      key={pNum}
                      type="button"
                      disabled={isLocked}
                      onClick={() => goToPage(pNum)}
                      title={
                        isLocked
                          ? `หน้า ${pNum} ยังไม่ปลดล็อก (ต้องอ่านหน้าก่อนหน้าให้ครบก่อน)`
                          : isDone
                            ? `หน้า ${pNum} (อ่านผ่านแล้ว)`
                            : `หน้า ${pNum}`
                      }
                      className={`h-7 min-w-[28px] px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-all ${isCurrent
                          ? "bg-emerald-600 text-white ring-2 ring-emerald-400/50 cursor-pointer"
                          : isDone
                            ? "bg-emerald-950/80 text-emerald-300 border border-emerald-700/60 hover:bg-emerald-900 cursor-pointer"
                            : isLocked
                              ? "bg-slate-800/60 text-slate-500 border border-slate-800 cursor-not-allowed"
                              : "bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
                        }`}
                    >
                      {isLocked ? (
                        <Lock size={10} />
                      ) : isDone && !isCurrent ? (
                        <CheckCircle2 size={10} className="text-emerald-400" />
                      ) : null}
                      <span>{pNum}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* กล่อง Canvas แสดงหน้าเอกสารปัจจุบัน */}
            <div
              className="relative mx-auto bg-white rounded-xl shadow-2xl overflow-hidden select-none border border-slate-700/50 shrink-0"
              style={
                renderedSize
                  ? {
                    width: renderedSize.width,
                    minHeight: renderedSize.height,
                  }
                  : { width: "100%", maxWidth: 820, minHeight: 420 }
              }
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
            >
              <canvas
                ref={canvasRef}
                className="block pointer-events-none select-none"
              />

              {renderingPage && (
                <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] z-20 flex items-center justify-center">
                  <Loader2 size={24} className="animate-spin text-emerald-700" />
                </div>
              )}

              {/* ชั้นป้องกันการคลิกขวา / ลากบันทึกรูป และลายน้ำบางๆ */}
              <div
                className="absolute inset-0 z-10 select-none flex items-center justify-center overflow-hidden"
                onContextMenu={(e) => e.preventDefault()}
                onDragStart={(e) => e.preventDefault()}
                aria-hidden="true"
              >
                <span className="text-slate-900/[0.045] font-extrabold text-xl sm:text-3xl tracking-widest -rotate-24 whitespace-nowrap select-none pointer-events-none">
                  VIEW ONLY · ห้ามดาวน์โหลด
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* =================================================================
          3. Bottom Control Bar: ปุ่มก่อนหน้า, ตัวนับเวลา/สถานะปลดล็อก และปุ่มถัดไป/จบ
         ================================================================= */}
      <div className="px-3 sm:px-5 py-3 bg-slate-900 border-t border-slate-800 text-white shrink-0">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          {/* ปุ่มหน้าก่อนหน้า */}
          <button
            type="button"
            disabled={loadingDoc || currentPage <= 1}
            onClick={() => goToPage(currentPage - 1)}
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-100 border border-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <ChevronLeft size={15} />
            <span>หน้าก่อนหน้า</span>
          </button>

          {/* ตรงกลาง: สถานะตัวนับเวลา / สถานะการปลดล็อก */}
          <div className="text-center flex items-center justify-center gap-2 text-xs">
            {totalPages > 0 && (
              <>
                {isFocusPaused && !isCurrentPageCompleted ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
                    <AlertTriangle size={14} />
                    <span>หยุดนับเวลาชั่วคราว (เหลือ {displayRemaining} วิ)</span>
                  </span>
                ) : !isCurrentPageCompleted && displayRemaining > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold tabular-nums">
                    <Clock size={14} />
                    <span>
                      กรุณาอ่านหน้านี้ · รอปลดล็อกอีก {displayRemaining} วิ
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                    <CheckCircle2 size={14} />
                    <span>
                      ผ่านหน้า {currentPage} แล้ว · อ่านครบ{" "}
                      {completedPages.length}/{totalPages} หน้า ({progressPercent}
                      %)
                    </span>
                  </span>
                )}
              </>
            )}
          </div>

          {/* ปุ่มหน้าถัดไป หรือ อ่านครบทุกหน้าแล้ว ✓ ในหน้าสุดท้าย (Manual Advance เท่านั้น) */}
          {isLastPage ? (
            <button
              type="button"
              disabled={!canFinishLastPage}
              onClick={handleCloseModal}
              className={`w-full sm:w-auto px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${canFinishLastPage
                  ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm cursor-pointer"
                  : "bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed"
                }`}
            >
              {canFinishLastPage ? (
                <>
                  <CheckCircle2 size={15} />
                  <span>อ่านครบทุกหน้าแล้ว ✓</span>
                </>
              ) : (
                <>
                  <Clock size={14} />
                  <span>
                    {isFocusPaused
                      ? `หยุดชั่วคราว (${displayRemaining} วิ)`
                      : `รออ่านอีก ${displayRemaining} วิ...`}
                  </span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={!canGoNext}
              onClick={() => goToPage(currentPage + 1)}
              className={`w-full sm:w-auto px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${canGoNext
                  ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm cursor-pointer"
                  : "bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed"
                }`}
            >
              {canGoNext ? (
                <>
                  <span>หน้าถัดไป</span>
                  <ChevronRight size={15} />
                </>
              ) : (
                <>
                  <Clock size={14} />
                  <span>
                    {isFocusPaused
                      ? `หยุดชั่วคราว (${displayRemaining} วิ)`
                      : `รออ่านอีก ${displayRemaining} วิ...`}
                  </span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
