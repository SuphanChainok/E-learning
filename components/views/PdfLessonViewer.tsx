"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  FileText,
  CheckCircle2,
  Clock,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  X,
  Loader2,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  BookOpen,
  Sparkles,
} from "lucide-react";
import { formatFileSize, type PdfProgress } from "../../lib/types";
import {
  PAGE_REQUIRED_SECONDS,
  buildPdfProxyFetchUrl,
  getMaxUnlockedPage,
  hasNoVerticalOverflow,
  isScrolledToBottom,
} from "../../lib/pdf-progress";

export interface PdfReadingState {
  isDocumentOpened: boolean;
  hasReachedPageBottom: boolean;
  /** Alias เพื่อความเข้ากันได้กับตัวเรียกเดิม */
  hasReachedBottom: boolean;
  remainingSeconds: number;
  requiredSeconds: number;
  elapsedSeconds: number;
  isCurrentPageCompleted: boolean;
  isAllPagesCompleted: boolean;
  isUnlocked: boolean;
  currentPage: number;
  totalPages: number;
  completedPagesCount: number;
}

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
  hasNextLesson?: boolean;
  onNextLesson?: () => void;
  allLessonsCompleted?: boolean;
  canTakeQuiz?: boolean;
  onOpenQuiz?: () => void;
  onProgress?: (progress: PdfProgress) => void;
  onReaderOpenChange?: (isOpen: boolean) => void;
  onReadingStateChange?: (state: PdfReadingState) => void;
  onMarkCompleted?: () => void | Promise<void>;
}

const SCROLL_BOTTOM_THRESHOLD_PX = 16;
const SHORT_PAGE_GRACE_MS = 1000;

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
  hasNextLesson = false,
  onNextLesson,
  allLessonsCompleted = false,
  canTakeQuiz = false,
  onOpenQuiz,
  onProgress,
  onReaderOpenChange,
  onReadingStateChange,
}: PdfLessonViewerProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  const initialProgressRef = useRef(initialProgress);
  initialProgressRef.current = initialProgress;

  // เฉพาะเมื่อบทเรียนมีสถานะเรียนจบจริงในฐานข้อมูลแล้วเท่านั้น (ห้ามเติมค่า 1..N อัตโนมัติถ้า !isLessonCompleted)
  const isPdfProgressStrictlyDone = Boolean(
    initialProgress &&
      initialProgress.completed === true &&
      initialProgress.totalPages > 0 &&
      initialProgress.completedPages.length >= initialProgress.totalPages,
  );
  const isLessonCompletedFromServer = Boolean(
    isPdfProgressStrictlyDone || (isCompleted && !initialProgress),
  );
  const isLessonCompletedFromServerRef = useRef(isLessonCompletedFromServer);
  isLessonCompletedFromServerRef.current = isLessonCompletedFromServer;

  // ต้องกดปุ่มเปิดดูไฟล์บนหน้าเนื้อหาก่อนจึงจะเปิด Dark Fullscreen Modal และเริ่มโหลด/นับเวลา
  const [isDocumentOpened, setIsDocumentOpened] = useState<boolean>(false);

  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [totalPages, setTotalPages] = useState<number>(
    initialProgress?.totalPages ?? 0,
  );
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [completedPages, setCompletedPages] = useState<number[]>(
    Array.isArray(initialProgress?.completedPages)
      ? initialProgress.completedPages
      : [],
  );
  const completedPagesRef = useRef(completedPages);
  completedPagesRef.current = completedPages;

  const [zoom, setZoom] = useState<number>(1);
  const [containerWidth, setContainerWidth] = useState<number>(920);
  const [renderedSize, setRenderedSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [pageRenderedForPage, setPageRenderedForPage] = useState<number | null>(
    null,
  );
  const [renderingPage, setRenderingPage] = useState<boolean>(false);

  const [loadingDoc, setLoadingDoc] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [savingProgress, setSavingProgress] = useState<boolean>(false);

  // เงื่อนไขควบคุมการอ่านทีละหน้า (เมื่อ !isLessonCompleted)
  const [showIntroModal, setShowIntroModal] = useState<boolean>(false);
  const [hasReachedPageBottom, setHasReachedPageBottom] =
    useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [isFocusPaused, setIsFocusPaused] = useState<boolean>(false);

  const isAllPagesCompleted =
    totalPages > 0 && completedPages.length >= totalPages;
  const isEffectiveCompleted = Boolean(
    isLessonCompletedFromServer || isAllPagesCompleted,
  );
  const isCurrentPageCompleted = Boolean(
    isEffectiveCompleted || completedPages.includes(currentPage),
  );
  const maxUnlockedPage =
    totalPages > 0
      ? isEffectiveCompleted
        ? totalPages
        : getMaxUnlockedPage(completedPages, totalPages)
      : 1;

  const perPageSeconds = PAGE_REQUIRED_SECONDS;
  const remainingSeconds = isCurrentPageCompleted
    ? 0
    : Math.max(0, perPageSeconds - elapsedSeconds);
  const canOpenQuizNow = Boolean(
    canTakeQuiz && isEffectiveCompleted && allLessonsCompleted,
  );
  const effectiveCompletedCount = isEffectiveCompleted
    ? totalPages
    : completedPages.length;
  const progressPercent = isEffectiveCompleted
    ? 100
    : totalPages > 0
      ? Math.min(100, Math.round((completedPages.length / totalPages) * 100))
      : initialProgress?.progressPercent ?? 0;

  const displayFileName =
    fileName || pdfUrl.split("/").pop() || `${title || "เอกสารบทเรียน"}.pdf`;
  const formattedSize = formatFileSize(fileSize);

  // บันทึกความคืบหน้ารายหน้าลง MongoDB ผ่าน POST /api/progress
  const persistProgress = useCallback(
    async (
      nextCompletedPages: number[],
      nextLastPage: number,
      pagesCount: number,
    ) => {
      if (pagesCount <= 0) return;
      const uniqueSorted = Array.from(
        new Set(
          nextCompletedPages.filter(
            (p) => Number.isInteger(p) && p >= 1 && p <= pagesCount,
          ),
        ),
      ).sort((a, b) => a - b);
      const pct = Math.min(
        100,
        Math.round((uniqueSorted.length / pagesCount) * 100),
      );
      setSavingProgress(true);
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
            completedPages: uniqueSorted,
            lastPage: Math.max(1, Math.min(pagesCount, nextLastPage)),
            totalPages: pagesCount,
            progressPercent: pct,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            (data as { error?: string }).error ||
              "ไม่สามารถบันทึกความคืบหน้าการอ่านเอกสารได้",
          );
        }
        if (data.pdfProgress) {
          const saved = data.pdfProgress as PdfProgress;
          setCompletedPages(saved.completedPages ?? uniqueSorted);
          onProgressRef.current?.(saved);
        }
      } catch (err) {
        setSyncError(
          err instanceof Error
            ? err.message
            : "ไม่สามารถซิงก์ความคืบหน้ากับเซิร์ฟเวอร์ได้",
        );
      } finally {
        setSavingProgress(false);
      }
    },
    [courseId, lessonId],
  );

  // รีเซ็ต State ทั้งหมดกลับสู่หน้าปกเมื่อเปลี่ยนไปบทเรียน PDF อื่น
  useEffect(() => {
    setIsDocumentOpened(false);
    setShowIntroModal(false);
    setHasReachedPageBottom(false);
    setElapsedSeconds(0);
    setCurrentPage(1);
    setPdfDoc(null);
    setTotalPages(initialProgress?.totalPages ?? 0);
    setCompletedPages(
      Array.isArray(initialProgress?.completedPages)
        ? initialProgress.completedPages
        : [],
    );
    setZoom(1);
    setRenderedSize(null);
    setPageRenderedForPage(null);
    setLoadingDoc(false);
    setSyncError(null);
    setErrorMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, lessonId, pdfUrl]);

  // ซิงก์เฉพาะเมื่อบทเรียนเรียนจบจริงจาก Server แล้วเท่านั้น (ห้ามเติม 1..N ถ้า !isLessonCompleted)
  useEffect(() => {
    if (isLessonCompletedFromServer) {
      setShowIntroModal(false);
      setHasReachedPageBottom(true);
      if (totalPages > 0) {
        setCompletedPages(
          Array.from({ length: totalPages }, (_, idx) => idx + 1),
        );
      }
    }
  }, [isLessonCompletedFromServer, totalPages]);

  // แจ้ง ClassroomView เมื่อ Dark Fullscreen Modal เปิดอยู่ เพื่อไม่ให้ AutoQuizModal ซ้อนทับ
  useEffect(() => {
    onReaderOpenChange?.(isDocumentOpened || showIntroModal);
    return () => {
      onReaderOpenChange?.(false);
    };
  }, [isDocumentOpened, showIntroModal, onReaderOpenChange]);

  // ส่งสถานะการอ่านแบบเรียลไทม์กลับไปให้ ClassroomView เพื่อคุมแท็บแบบทดสอบและปุ่ม "ถัดไป"
  useEffect(() => {
    onReadingStateChange?.({
      isDocumentOpened,
      hasReachedPageBottom,
      hasReachedBottom: hasReachedPageBottom,
      remainingSeconds,
      requiredSeconds: perPageSeconds,
      elapsedSeconds,
      isCurrentPageCompleted,
      isAllPagesCompleted,
      isUnlocked: isEffectiveCompleted,
      currentPage,
      totalPages,
      completedPagesCount: effectiveCompletedCount,
    });
  }, [
    isDocumentOpened,
    hasReachedPageBottom,
    remainingSeconds,
    perPageSeconds,
    elapsedSeconds,
    isCurrentPageCompleted,
    isAllPagesCompleted,
    isEffectiveCompleted,
    currentPage,
    totalPages,
    effectiveCompletedCount,
    onReadingStateChange,
  ]);

  // ปิดหน้าต่าง Dark Fullscreen Modal
  const handleCloseDocument = useCallback(() => {
    setShowIntroModal(false);
    setIsDocumentOpened(false);
    setIsFocusPaused(false);
  }, []);

  // ล็อกการเลื่อนหน้าเว็บหลักเมื่อ Dark Fullscreen Modal เปิดอยู่
  useEffect(() => {
    if (!isDocumentOpened) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isDocumentOpened]);

  // ตรวจจับขนาดกล่องแสดงผลภายใน Dark Fullscreen Modal
  useEffect(() => {
    if (!isDocumentOpened) return;
    const updateWidth = () => {
      const el = scrollContainerRef.current;
      const width = el?.clientWidth || window.innerWidth || 920;
      setContainerWidth(width);
    };

    updateWidth();
    window.addEventListener("resize", updateWidth);

    let resizeObserver: ResizeObserver | null = null;
    const el = scrollContainerRef.current;
    if (el && typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(updateWidth);
      resizeObserver.observe(el);
    }

    return () => {
      window.removeEventListener("resize", updateWidth);
      resizeObserver?.disconnect();
    };
  }, [isDocumentOpened]);

  // หยุดนับเวลาชั่วคราวเมื่อสลับแท็บ/เสีย Focus, รองรับ Esc ปิด Modal และกันคีย์ลัดบันทึก/พิมพ์
  useEffect(() => {
    if (!isDocumentOpened) return;
    const handleVisibilityChange = () => {
      setIsFocusPaused(document.hidden);
    };
    const handleBlur = () => setIsFocusPaused(true);
    const handleFocus = () => setIsFocusPaused(document.hidden);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showIntroModal) {
          setShowIntroModal(false);
        } else {
          handleCloseDocument();
        }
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

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("keydown", handleKeyDown, { capture: true });

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
    };
  }, [isDocumentOpened, showIntroModal, handleCloseDocument]);

  // โหลดไฟล์ PDF ด้วย pdfjs-dist เฉพาะเมื่อผู้เรียนกดปุ่มเปิดอ่านเอกสารแล้วเท่านั้น
  useEffect(() => {
    if (!isDocumentOpened || !pdfUrl) return;
    let cancelled = false;
    let loadedDoc: any = null;

    async function loadPdf() {
      setLoadingDoc(true);
      setErrorMsg(null);
      setPdfDoc(null);
      setRenderedSize(null);
      setPageRenderedForPage(null);

      try {
        const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const token =
          typeof window !== "undefined"
            ? window.localStorage.getItem("aag_auth_token") || ""
            : "";
        const headers: Record<string, string> = {
          "bypass-tunnel-reminder": "true",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };

        const proxyUrl = buildPdfProxyFetchUrl(pdfUrl);
        let res = await fetch(proxyUrl, {
          credentials: "same-origin",
          headers,
        });

        if (!res.ok && pdfUrl.startsWith("/")) {
          res = await fetch(pdfUrl, {
            credentials: "same-origin",
            headers,
          });
        }

        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(
            (errBody as { error?: string }).error ||
              `ไม่สามารถเปิดไฟล์เอกสาร PDF ได้ (HTTP ${res.status})`,
          );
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
        const latestCompletedFromServer = isLessonCompletedFromServerRef.current;
        const latestSavedPages =
          initialProgressRef.current?.completedPages ??
          completedPagesRef.current ??
          [];

        // เฉพาะบทเรียนที่เรียนจบแล้วจริงจึงเติม 1..N; หากยังไม่จบใช้เฉพาะหน้าที่บันทึกไว้จริง
        const initCompleted = latestCompletedFromServer
          ? Array.from({ length: pagesCount }, (_, idx) => idx + 1)
          : Array.from(
              new Set(
                latestSavedPages.filter(
                  (p) => Number.isInteger(p) && p >= 1 && p <= pagesCount,
                ),
              ),
            ).sort((a, b) => a - b);

        // เริ่มที่หน้า 1 (หรือหน้าที่ยังไม่จบถัดไปกรณีเคยอ่านค้างไว้บางหน้า)
        const startPage = latestCompletedFromServer
          ? 1
          : getMaxUnlockedPage(initCompleted, pagesCount);

        const isStartPageDone =
          latestCompletedFromServer || initCompleted.includes(startPage);

        setTotalPages(pagesCount);
        setCompletedPages(initCompleted);
        setCurrentPage(startPage);
        setHasReachedPageBottom(isStartPageDone);
        setElapsedSeconds(0);
        setPdfDoc(loadedDoc);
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
  }, [isDocumentOpened, pdfUrl]);

  // เรนเดอร์เฉพาะหน้าปัจจุบัน (ทีละ 1 หน้า) ลงบน <canvas>
  useEffect(() => {
    if (!isDocumentOpened || loadingDoc || !pdfDoc || totalPages <= 0) return;
    let cancelled = false;
    let activeRenderTask: {
      cancel?: () => void;
      promise: Promise<void>;
    } | null = null;

    async function renderSinglePage() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setRenderingPage(true);
      setPageRenderedForPage(null);

      try {
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const maxBaseWidth = Math.max(
          260,
          Math.min(containerWidth - 40, 960),
        );
        const fitScale = maxBaseWidth / baseViewport.width;
        const effectiveScale = Math.max(0.45, fitScale * zoom);
        const viewport = page.getViewport({ scale: effectiveScale });

        if (cancelled || !canvasRef.current) return;
        const ctx = canvasRef.current.getContext("2d");
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssW = Math.floor(viewport.width);
        const cssH = Math.floor(viewport.height);

        canvasRef.current.width = Math.floor(viewport.width * dpr);
        canvasRef.current.height = Math.floor(viewport.height * dpr);
        canvasRef.current.style.width = `${cssW}px`;
        canvasRef.current.style.height = `${cssH}px`;

        setRenderedSize({ width: cssW, height: cssH });

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const task = page.render({
          canvas: canvasRef.current,
          canvasContext: ctx,
          viewport,
        });
        activeRenderTask = task;
        await task.promise;

        if (!cancelled) {
          setPageRenderedForPage(currentPage);
        }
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

    void renderSinglePage();

    return () => {
      cancelled = true;
      try {
        activeRenderTask?.cancel?.();
      } catch {
        // ignore cancel error
      }
    };
  }, [
    isDocumentOpened,
    loadingDoc,
    pdfDoc,
    totalPages,
    currentPage,
    zoom,
    containerWidth,
  ]);

  // รีเซ็ต Scroll กลับด้านบนสุดทุกครั้งที่เปลี่ยนหน้า (currentPage เปลี่ยน)
  useEffect(() => {
    if (!isDocumentOpened) return;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [isDocumentOpened, currentPage]);

  // ตรวจจับการเลื่อนลงสุดของหน้าปัจจุบันจริงเท่านั้น (scrollTop + clientHeight >= scrollHeight - 16)
  const handleScroll = useCallback(() => {
    if (
      !isDocumentOpened ||
      hasReachedPageBottom ||
      isCurrentPageCompleted ||
      isEffectiveCompleted ||
      showIntroModal ||
      loadingDoc ||
      renderingPage ||
      Boolean(errorMsg) ||
      pageRenderedForPage !== currentPage
    ) {
      return;
    }
    const el = scrollContainerRef.current;
    if (!el) return;

    const hasScrollbar = !hasNoVerticalOverflow(
      el.clientHeight,
      el.scrollHeight,
      2,
    );
    if (
      hasScrollbar &&
      el.scrollTop > 0 &&
      isScrolledToBottom(
        el.scrollTop,
        el.clientHeight,
        el.scrollHeight,
        SCROLL_BOTTOM_THRESHOLD_PX,
      )
    ) {
      setHasReachedPageBottom(true);
    }
  }, [
    isDocumentOpened,
    hasReachedPageBottom,
    isCurrentPageCompleted,
    isEffectiveCompleted,
    showIntroModal,
    loadingDoc,
    renderingPage,
    errorMsg,
    pageRenderedForPage,
    currentPage,
  ]);

  // กรณีพิเศษ: หากหน้านั้นสั้นจนไม่มี Scrollbar (scrollHeight <= clientHeight)
  // รออย่างน้อย 1 วินาทีหลังหน้าเรนเดอร์เสร็จ (และปิด Pop-up แล้ว) จึงถือว่าเลื่อนสุดและเริ่มนับเวลา
  useEffect(() => {
    if (
      !isDocumentOpened ||
      hasReachedPageBottom ||
      isCurrentPageCompleted ||
      isEffectiveCompleted ||
      showIntroModal ||
      loadingDoc ||
      renderingPage ||
      Boolean(errorMsg) ||
      pageRenderedForPage !== currentPage ||
      totalPages <= 0
    ) {
      return;
    }

    const timerId = window.setTimeout(() => {
      const container = scrollContainerRef.current;
      if (!container) return;
      if (
        hasNoVerticalOverflow(
          container.clientHeight,
          container.scrollHeight,
          2,
        )
      ) {
        setHasReachedPageBottom(true);
      }
    }, SHORT_PAGE_GRACE_MS);

    return () => window.clearTimeout(timerId);
  }, [
    isDocumentOpened,
    hasReachedPageBottom,
    isCurrentPageCompleted,
    isEffectiveCompleted,
    showIntroModal,
    loadingDoc,
    renderingPage,
    errorMsg,
    pageRenderedForPage,
    currentPage,
    totalPages,
    zoom,
    containerWidth,
  ]);

  // ตัวนับเวลา 20 วินาทีของหน้าปัจจุบัน: เริ่มนับเฉพาะเมื่อเปิดไฟล์ + ปิด Pop-up + เลื่อนลงสุดหน้าจริง
  useEffect(() => {
    if (
      !isDocumentOpened ||
      !hasReachedPageBottom ||
      showIntroModal ||
      isCurrentPageCompleted ||
      isEffectiveCompleted ||
      loadingDoc ||
      renderingPage ||
      Boolean(errorMsg) ||
      pageRenderedForPage !== currentPage ||
      totalPages <= 0 ||
      isFocusPaused ||
      elapsedSeconds >= perPageSeconds
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        return next >= perPageSeconds ? perPageSeconds : next;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    isDocumentOpened,
    hasReachedPageBottom,
    showIntroModal,
    isCurrentPageCompleted,
    isEffectiveCompleted,
    loadingDoc,
    renderingPage,
    errorMsg,
    pageRenderedForPage,
    currentPage,
    totalPages,
    isFocusPaused,
    elapsedSeconds,
    perPageSeconds,
  ]);

  // เมื่อนับเวลาครบ 20 วินาทีของหน้าปัจจุบัน: เพิ่ม currentPage เข้า completedPages และบันทึกความคืบหน้าลงระบบ
  useEffect(() => {
    if (
      !isDocumentOpened ||
      !hasReachedPageBottom ||
      showIntroModal ||
      isCurrentPageCompleted ||
      isEffectiveCompleted ||
      loadingDoc ||
      renderingPage ||
      Boolean(errorMsg) ||
      pageRenderedForPage !== currentPage ||
      totalPages <= 0 ||
      elapsedSeconds < perPageSeconds
    ) {
      return;
    }

    const nextCompleted = Array.from(
      new Set([...completedPages, currentPage]),
    ).sort((a, b) => a - b);
    setCompletedPages(nextCompleted);
    void persistProgress(nextCompleted, currentPage, totalPages);
  }, [
    isDocumentOpened,
    hasReachedPageBottom,
    showIntroModal,
    isCurrentPageCompleted,
    isEffectiveCompleted,
    loadingDoc,
    renderingPage,
    errorMsg,
    pageRenderedForPage,
    currentPage,
    totalPages,
    elapsedSeconds,
    perPageSeconds,
    completedPages,
    persistProgress,
  ]);

  // เปลี่ยนหน้า (ย้อนกลับได้ตลอด, ห้ามกดข้ามหน้าเกิน maxUnlockedPage เมื่อยังไม่จบ; กดเลือกได้ทุกหน้าเมื่อจบแล้ว)
  const goToPage = useCallback(
    (targetPage: number) => {
      if (totalPages <= 0) return;
      const maxAllowed = isEffectiveCompleted ? totalPages : maxUnlockedPage;
      const clamped = Math.max(1, Math.min(maxAllowed, targetPage));
      if (clamped === currentPage) return;

      const targetAlreadyDone =
        isEffectiveCompleted || completedPages.includes(clamped);

      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
      setPageRenderedForPage(null);
      setCurrentPage(clamped);
      setHasReachedPageBottom(targetAlreadyDone);
      setElapsedSeconds(targetAlreadyDone ? perPageSeconds : 0);
    },
    [
      totalPages,
      isEffectiveCompleted,
      maxUnlockedPage,
      currentPage,
      completedPages,
      perPageSeconds,
    ],
  );

  // กดปุ่มจากหน้าปกเพื่อเปิด Dark Fullscreen Modal
  const handleOpenDocument = useCallback(() => {
    setIsDocumentOpened(true);
    if (!isLessonCompletedFromServer && !isAllPagesCompleted) {
      setShowIntroModal(true);
    }
  }, [isLessonCompletedFromServer, isAllPagesCompleted]);

  const canGoPrevPage = !loadingDoc && totalPages > 0 && currentPage > 1;
  const canGoNextPage =
    !loadingDoc &&
    totalPages > 0 &&
    currentPage < totalPages &&
    isCurrentPageCompleted;

  const nextPageLockedTooltip = !hasReachedPageBottom
    ? "กรุณาเลื่อนอ่านหน้านี้ลงไปจนสุดเพื่อเริ่มนับเวลา"
    : remainingSeconds > 0
      ? `เลื่อนอ่านสุดหน้าแล้ว — กำลังนับเวลา (เหลืออีก ${remainingSeconds} วินาที)`
      : "กำลังปลดล็อกหน้าถัดไป...";

  const nextLessonLockedTooltip = !isEffectiveCompleted
    ? totalPages > 0
      ? `กรุณาอ่านและนับเวลาให้ครบทุกหน้าก่อน (อ่านครบแล้ว ${completedPages.length}/${totalPages} หน้า)`
      : "กรุณาเปิดและอ่านเอกสารให้ครบทุกหน้าก่อนจึงจะสามารถทำแบบทดสอบได้"
    : "กรุณาเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบได้";

  const hasPartialSavedProgress =
    !isEffectiveCompleted && completedPages.length > 0;
  const coverResumePage =
    totalPages > 0 ? getMaxUnlockedPage(completedPages, totalPages) : 1;
  const coverButtonLabel = isEffectiveCompleted
    ? "เปิดทบทวนเอกสาร PDF"
    : hasPartialSavedProgress
      ? `อ่านต่อจากหน้า ${coverResumePage}`
      : "เปิดอ่านเอกสาร PDF";

  // =========================================================================
  // Pop-up คำแนะนำการอ่าน (แสดงบน Dark Fullscreen Modal เมื่อยังไม่จบบทเรียน)
  // =========================================================================
  const introModalContent = (
    <div
      className="fixed inset-0 z-[140] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-guide-modal-title"
    >
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden animate-in zoom-in-95 duration-150">
        <div className="h-1.5 bg-gradient-to-r from-emerald-800 via-emerald-600 to-teal-500" />
        <div className="p-6 sm:p-7 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center mx-auto shadow-xs">
            <BookOpen size={28} />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[11px] font-bold">
              PDF READING GUIDE
            </span>
            <h3
              id="pdf-guide-modal-title"
              className="m-0 text-lg sm:text-xl font-extrabold text-slate-900"
            >
              คำแนะนำการอ่านเอกสาร
            </h3>
            <p className="m-0 text-sm text-slate-600 leading-relaxed">
              กรุณาเลื่อนอ่านเอกสารลงไปจนสุดและรอนับเวลาให้ครบในแต่ละหน้า
              จึงจะสามารถกดไป{" "}
              <strong className="text-slate-900">&apos;หน้าถัดไป&apos;</strong>{" "}
              และจบบทเรียนได้
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200/70 px-4 py-3 text-left text-xs text-slate-600 space-y-1.5">
            <div className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <span>
                เลื่อน Scrollbar ของหน้าเอกสารลงไปจนถึงขอบล่างสุดจริง
                ระบบจึงจะเริ่มนับเวลา
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <span>
                รอนับเวลาหน้าปัจจุบันให้ครบ (หน้าละ {perPageSeconds} วินาที)
                เพื่อปลดล็อกปุ่ม &apos;หน้าถัดไป&apos; ทีละหน้า
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <span>
                เมื่ออ่านครบทุกหน้าถึงหน้าสุดท้าย
                จึงจะปลดล็อกบทเรียนถัดไปและแบบทดสอบหลังเรียน
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowIntroModal(false)}
            className="w-full py-3 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold shadow-sm transition-all cursor-pointer"
          >
            รับทราบ / เริ่มอ่านเอกสาร
          </button>
        </div>
      </div>
    </div>
  );

  // =========================================================================
  // Dark Fullscreen Modal (fixed inset-0 z-[120] bg-slate-950)
  // =========================================================================
  const darkFullscreenModal = (
    <div
      className="fixed inset-0 z-[120] bg-slate-950 text-white flex flex-col select-none print:hidden animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label={`อ่านเอกสาร ${title || displayFileName}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 1. แถบ Header ด้านบน (พื้นหลังสีเข้ม + เส้น Progress Bar สีเขียวด้านล่างแถบ) */}
      <header className="px-3 sm:px-5 py-3 bg-slate-900 border-b border-slate-800 text-white flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        {/* ฝั่งซ้าย: ไอคอน PDF, ชื่อบทเรียน, ป้ายสีเหลือง "อ่านอย่างเดียว", และชื่อไฟล์กับขนาดไฟล์ */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center justify-center shrink-0">
            <FileText size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h3
                className="m-0 text-xs sm:text-sm font-bold text-white truncate"
                title={title || displayFileName}
              >
                {title || displayFileName}
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30 text-[10px] font-semibold shrink-0">
                <Lock size={10} />
                <span>อ่านอย่างเดียว</span>
              </span>
            </div>
            <p
              className="m-0 mt-0.5 text-[11px] text-slate-400 truncate"
              title={displayFileName}
            >
              {displayFileName}
              {formattedSize ? ` · ${formattedSize}` : ""}
            </p>
          </div>
        </div>

        {/* ฝั่งขวา: ป้ายเลขหน้า, ป้ายเปอร์เซ็นต์, ปุ่มซูม (- 100% +), และปุ่ม × ปิด */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap justify-end">
          {totalPages > 0 && (
            <>
              <span className="px-2.5 py-1 rounded-xl bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 tabular-nums whitespace-nowrap">
                หน้า {currentPage} / {totalPages}
              </span>
              <span
                className={`px-2.5 py-1 rounded-xl border text-xs font-bold tabular-nums whitespace-nowrap ${
                  progressPercent >= 100
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                    : "bg-slate-800 border-slate-700 text-emerald-300"
                }`}
              >
                {progressPercent}%
              </span>
            </>
          )}

          {/* ปุ่มซูมเข้า-ออก (- 100% +) */}
          <div className="flex items-center gap-0.5 bg-slate-800 border border-slate-700 rounded-xl px-1 py-1">
            <button
              type="button"
              onClick={() =>
                setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))
              }
              className="w-6 h-6 rounded-lg text-slate-200 hover:bg-slate-700 flex items-center justify-center cursor-pointer transition-colors"
              title="ย่อหน้าเอกสาร (-)"
              aria-label="ย่อหน้าเอกสาร"
            >
              <Minus size={14} />
            </button>
            <span className="text-[11px] font-semibold text-slate-200 px-1.5 min-w-[42px] text-center tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))
              }
              className="w-6 h-6 rounded-lg text-slate-200 hover:bg-slate-700 flex items-center justify-center cursor-pointer transition-colors"
              title="ขยายหน้าเอกสาร (+)"
              aria-label="ขยายหน้าเอกสาร"
            >
              <Plus size={14} />
            </button>
            {zoom !== 1 && (
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="w-6 h-6 rounded-lg text-slate-300 hover:bg-slate-700 flex items-center justify-center cursor-pointer ml-0.5 transition-colors"
                title="รีเซ็ตขนาดพอดีจอ (100%)"
                aria-label="รีเซ็ตขนาดพอดีจอ"
              >
                <RotateCcw size={12} />
              </button>
            )}
          </div>

          {/* ปุ่ม × ปิด */}
          <button
            type="button"
            onClick={handleCloseDocument}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white border border-slate-700 hover:border-rose-500 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
            aria-label="ปิดหน้าต่างอ่านเอกสาร"
          >
            <X size={15} />
            <span>ปิด</span>
          </button>
        </div>
      </header>

      {/* เส้น Progress Bar สีเขียวด้านล่างแถบ Header */}
      <div className="h-1 w-full bg-slate-800 overflow-hidden shrink-0">
        <div
          className="h-full bg-emerald-500 transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* แถบเตือนหากสลับแท็บ/หน้าต่างระหว่างกำลังนับเวลา */}
      {isFocusPaused &&
        hasReachedPageBottom &&
        !isCurrentPageCompleted &&
        !isEffectiveCompleted &&
        remainingSeconds > 0 && (
          <div
            role="alert"
            className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/30 text-amber-200 text-xs font-semibold flex items-center justify-center gap-2 shrink-0"
          >
            <AlertTriangle size={14} className="text-amber-400 shrink-0" />
            <span>
              หยุดนับเวลาชั่วคราว กรุณาเปิดหน้าเอกสารนี้ค้างไว้เพื่ออ่านต่อ
              (เหลืออีก {remainingSeconds} วินาที)
            </span>
          </div>
        )}

      {/* 2. พื้นที่แสดงเอกสารตรงกลาง (พื้นหลังสีเข้ม มี Scrollbar แนวตั้ง) */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-auto bg-slate-950 p-3 sm:p-6 flex flex-col items-center relative"
      >
        {loadingDoc && (
          <div className="my-auto flex flex-col items-center justify-center gap-3 text-slate-300 py-12">
            <Loader2 size={32} className="animate-spin text-emerald-400" />
            <p className="m-0 text-sm font-semibold text-white">
              กำลังโหลดเอกสาร PDF...
            </p>
            <p className="m-0 text-xs text-slate-400">
              แสดงผลในโหมดอ่านอย่างเดียว (ไม่อนุญาตให้ดาวน์โหลด)
            </p>
          </div>
        )}

        {!loadingDoc && errorMsg && (
          <div className="my-auto max-w-md w-full p-6 rounded-2xl bg-slate-900 border border-rose-500/30 text-center space-y-3 shadow-xl">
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
              onClick={handleCloseDocument}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              กลับไปหน้าบทเรียน
            </button>
          </div>
        )}

        {!loadingDoc && !errorMsg && pdfDoc && totalPages > 0 && (
          <>
            {/* แถบปุ่มเลขหน้า (1, 2, 3, ...) จัดกึ่งกลาง พร้อมติ๊กถูกสีเขียวสำหรับหน้าที่อ่านผ่านแล้ว */}
            {totalPages > 1 && totalPages <= 60 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 mb-4 max-w-4xl shrink-0">
                {Array.from({ length: totalPages }, (_, idx) => {
                  const pNum = idx + 1;
                  const isDone =
                    isEffectiveCompleted || completedPages.includes(pNum);
                  const isCurrent = pNum === currentPage;
                  const isLocked =
                    !isEffectiveCompleted && pNum > maxUnlockedPage;

                  return (
                    <button
                      key={pNum}
                      type="button"
                      disabled={isLocked}
                      onClick={() => {
                        if (!isLocked) goToPage(pNum);
                      }}
                      title={
                        isLocked
                          ? `หน้า ${pNum} ถูกล็อก (กรุณาอ่านและนับเวลา ${PAGE_REQUIRED_SECONDS} วินาทีในหน้าก่อนหน้าให้ครบก่อน)`
                          : isEffectiveCompleted
                            ? `หน้า ${pNum} (โหมดทบทวนอิสระ — คลิกเพื่อเปิดดูหน้านี้ทันที)`
                            : isDone
                              ? `หน้า ${pNum} (อ่านผ่านแล้ว)`
                              : `หน้า ${pNum}`
                      }
                      className={`h-7 min-w-[30px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-all ${
                        isCurrent
                          ? "bg-emerald-600 text-white ring-2 ring-emerald-400/40 border border-emerald-400/50 cursor-pointer shadow-sm"
                          : isDone
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 cursor-pointer"
                            : isLocked
                              ? "bg-slate-900 text-slate-600 border border-slate-800 cursor-not-allowed"
                              : "bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
                      }`}
                    >
                      {isLocked ? (
                        <Lock size={10} />
                      ) : isDone ? (
                        <CheckCircle2
                          size={11}
                          className={
                            isCurrent ? "text-emerald-100" : "text-emerald-400"
                          }
                        />
                      ) : null}
                      <span>{pNum}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* กรณีเอกสารยาวมากกว่า 60 หน้า และอยู่ในโหมดทบทวนอิสระ */}
            {totalPages > 60 && isEffectiveCompleted && (
              <div className="mb-4 flex items-center gap-2 text-xs text-slate-300 shrink-0">
                <span className="font-semibold">ข้ามไปยังหน้า:</span>
                <select
                  value={currentPage}
                  onChange={(e) => goToPage(Number(e.target.value))}
                  aria-label="เลือกหน้าที่ต้องการทบทวน"
                  className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-100"
                >
                  {Array.from({ length: totalPages }, (_, idx) => (
                    <option key={idx + 1} value={idx + 1}>
                      หน้า {idx + 1} / {totalPages}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* หน้า PDF พื้นหลังสีขาวจัดกึ่งกลางหน้าจอ (ทีละ 1 หน้า) */}
            <div
              className="relative mx-auto bg-white rounded-xl shadow-2xl overflow-hidden select-none border border-slate-700/60 shrink-0"
              style={
                renderedSize
                  ? {
                      width: renderedSize.width,
                      minHeight: renderedSize.height,
                    }
                  : { width: "100%", maxWidth: 840, minHeight: 460 }
              }
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
            >
              <canvas
                ref={canvasRef}
                className="block pointer-events-none select-none mx-auto"
              />

              {renderingPage && (
                <div className="absolute inset-0 bg-white/70 backdrop-blur-[1px] z-20 flex items-center justify-center">
                  <Loader2
                    size={26}
                    className="animate-spin text-emerald-700"
                  />
                </div>
              )}

              <span className="absolute bottom-2.5 right-3 z-20 px-2 py-0.5 rounded-md bg-slate-900/75 text-white text-[10px] font-semibold tabular-nums backdrop-blur-xs pointer-events-none">
                หน้า {currentPage} / {totalPages}
              </span>

              <div
                className="absolute inset-0 z-10 pointer-events-none select-none flex items-center justify-center overflow-hidden"
                aria-hidden="true"
              >
                <span className="text-slate-900/[0.045] font-extrabold text-xl sm:text-3xl tracking-widest -rotate-24 whitespace-nowrap">
                  VIEW ONLY · ห้ามดาวน์โหลด
                </span>
              </div>
            </div>

            {/* ป้ายบอกจุดท้ายหน้าเอกสาร */}
            <div className="pt-4 pb-3 flex items-center justify-center shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold ${
                  hasReachedPageBottom || isCurrentPageCompleted
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : "bg-slate-900 text-slate-400 border border-slate-800"
                }`}
              >
                {isCurrentPageCompleted ? (
                  <>
                    <CheckCircle2 size={13} className="text-emerald-400" />
                    <span>ผ่านหน้า {currentPage} แล้ว</span>
                  </>
                ) : hasReachedPageBottom ? (
                  <>
                    <Clock size={13} className="text-emerald-400" />
                    <span>
                      เลื่อนถึงท้ายหน้า {currentPage} แล้ว · กำลังนับเวลาเหลืออีก{" "}
                      {remainingSeconds} วินาที
                    </span>
                  </>
                ) : (
                  <>
                    <ChevronDown size={13} className="text-slate-400" />
                    <span>
                      เลื่อนลงมาถึงท้ายหน้า {currentPage} / {totalPages}{" "}
                      เพื่อเริ่มนับเวลา ({PAGE_REQUIRED_SECONDS} วินาที)
                    </span>
                  </>
                )}
              </span>
            </div>
          </>
        )}
      </div>

      {/* 3. แถบ Footer ด้านล่าง (พื้นหลังสีเข้ม: ซ้าย < หน้าก่อนหน้า | กลาง สถานะ | ขวา หน้าถัดไป > / อ่านครบทุกหน้าแล้ว ✓) */}
      <footer className="px-3 sm:px-5 py-3 bg-slate-900 border-t border-slate-800 text-white shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* ฝั่งซ้าย: ปุ่ม < หน้าก่อนหน้า */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              disabled={!canGoPrevPage}
              onClick={() => goToPage(currentPage - 1)}
              className={
                canGoPrevPage
                  ? "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                  : "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800/50 text-slate-500 border border-slate-800 text-xs sm:text-sm font-semibold cursor-not-allowed"
              }
            >
              <ChevronLeft size={15} />
              <span>หน้าก่อนหน้า</span>
            </button>
          </div>

          {/* ตรงกลาง: ข้อความสถานะการอ่าน */}
          <div className="flex-1 min-w-[200px] flex flex-col items-center justify-center text-center gap-0.5 px-2">
            {isEffectiveCompleted ? (
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-emerald-300">
                <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                <span>
                  ผ่านหน้า {currentPage} แล้ว • อ่านครบ {totalPages}/
                  {totalPages} หน้า (100%)
                  {isLessonCompletedFromServer ? " • โหมดทบทวนอิสระ" : ""}
                </span>
              </span>
            ) : isCurrentPageCompleted ? (
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-emerald-300 tabular-nums">
                <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                <span>
                  ผ่านหน้า {currentPage} แล้ว • อ่านครบ {completedPages.length}/
                  {totalPages} หน้า ({progressPercent}%)
                </span>
              </span>
            ) : !hasReachedPageBottom ? (
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-amber-300">
                <ChevronDown size={15} className="shrink-0 animate-bounce" />
                <span>
                  เลื่อนอ่านสุดหน้าเพื่อเริ่มนับเวลา ({PAGE_REQUIRED_SECONDS}{" "}
                  วินาที)
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-emerald-300 tabular-nums">
                <Clock size={15} className="text-emerald-400 shrink-0" />
                <span>
                  {savingProgress
                    ? "กำลังบันทึกความคืบหน้า..."
                    : `กำลังนับเวลาเหลืออีก ${remainingSeconds} วินาที`}
                </span>
              </span>
            )}

            {syncError && (
              <span className="text-[11px] font-semibold text-rose-400">
                {syncError}
              </span>
            )}
          </div>

          {/* ฝั่งขวา: ปุ่ม หน้าถัดไป > หรือ อ่านครบทุกหน้าแล้ว ✓ */}
          <div className="flex items-center gap-2 shrink-0 ml-auto sm:ml-0">
            {totalPages > 0 && currentPage < totalPages && (
              <button
                type="button"
                disabled={!canGoNextPage}
                onClick={() => goToPage(currentPage + 1)}
                title={
                  canGoNextPage
                    ? `ไปยังหน้า ${currentPage + 1}`
                    : nextPageLockedTooltip
                }
                className={
                  canGoNextPage
                    ? "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
                    : "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 text-slate-500 border border-slate-700/80 text-xs sm:text-sm font-bold cursor-not-allowed"
                }
              >
                {!canGoNextPage && <Lock size={13} className="shrink-0" />}
                <span>หน้าถัดไป</span>
                <ChevronRight size={15} />
              </button>
            )}

            {isEffectiveCompleted ? (
              <button
                type="button"
                onClick={handleCloseDocument}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
              >
                <CheckCircle2 size={15} className="shrink-0" />
                <span>อ่านครบทุกหน้าแล้ว ✓</span>
              </button>
            ) : (
              totalPages > 0 &&
              currentPage >= totalPages && (
                <button
                  type="button"
                  disabled
                  title={nextPageLockedTooltip}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 text-slate-500 border border-slate-700/80 text-xs sm:text-sm font-bold cursor-not-allowed"
                >
                  <Lock size={13} className="shrink-0" />
                  <span>
                    {!hasReachedPageBottom
                      ? "เลื่อนอ่านให้สุดหน้า"
                      : remainingSeconds > 0
                        ? `รออีก ${remainingSeconds} วินาที`
                        : "กำลังบันทึก..."}
                  </span>
                </button>
              )
            )}
          </div>
        </div>
      </footer>
    </div>
  );

  // =========================================================================
  // 1. หน้าเนื้อหาหลัก (Cover Card): กดปุ่มเพื่อเปิดดูไฟล์ PDF ใน Dark Fullscreen Modal
  // =========================================================================
  return (
    <>
      <div className="rounded-2xl overflow-hidden shadow-md bg-white border border-gray-200/90 flex flex-col">
        {/* Top Header Bar */}
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-gray-100 bg-emerald-50/40">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200/80 flex items-center justify-center shrink-0 shadow-2xs">
            <FileText size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/70 text-[10px] font-bold uppercase shrink-0">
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
              {totalPages > 0 && (
                <>
                  <span>จำนวน {totalPages} หน้า</span>
                  <span>•</span>
                </>
              )}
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

        {/* Center Cover Card */}
        <div className="bg-slate-50/80 py-9 sm:py-12 px-4 flex items-center justify-center min-h-[380px]">
          <div className="w-full max-w-md mx-auto bg-white rounded-2xl border border-gray-200/80 shadow-sm p-6 sm:p-8 text-center flex flex-col items-center">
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
              title={displayFileName}
            >
              {displayFileName}
              {formattedSize ? ` (${formattedSize})` : ""}
            </p>

            {/* เมตาดาต้าจำนวนหน้า + เวลาอ่าน */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs">
              {totalPages > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                  <FileText size={12} className="text-rose-500 shrink-0" />
                  <span>{totalPages} หน้า</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                <Clock size={12} className="text-emerald-600 shrink-0" />
                <span>ประมาณ {minutes} นาที</span>
              </span>
            </div>

            {/* แถบความคืบหน้าการอ่านเอกสาร */}
            <div className="w-full mt-5 p-3.5 rounded-xl bg-gray-50/90 border border-gray-100 text-left space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-gray-700">
                  ความคืบหน้าการอ่าน
                </span>
                <span className="font-bold tabular-nums text-emerald-700">
                  {totalPages > 0
                    ? `อ่านแล้ว ${progressPercent}% (${effectiveCompletedCount}/${totalPages} หน้า)`
                    : isEffectiveCompleted
                      ? "อ่านครบแล้ว 100%"
                      : "ยังไม่เริ่มอ่าน (0%)"}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-gray-200/80 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <div className="w-full mt-5 space-y-2.5">
              <button
                type="button"
                onClick={handleOpenDocument}
                className="w-full py-3 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <BookOpen size={17} />
                <span>{coverButtonLabel}</span>
              </button>

              <p className="m-0 inline-flex items-center justify-center gap-1.5 text-[11px] text-gray-500 pt-1">
                <Lock size={12} className="text-emerald-600 shrink-0" />
                <span>
                  {isEffectiveCompleted
                    ? "เรียนจบบทเรียนนี้แล้ว — โหมดทบทวนอิสระ (เลือกดูหน้าไหนก็ได้โดยไม่ต้องนับเวลา)"
                    : `กดปุ่มด้านบนเพื่อเปิดอ่านเต็มจอ เลื่อนลงสุดและนับเวลาหน้าละ ${PAGE_REQUIRED_SECONDS} วินาทีให้ครบทุกหน้า`}
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Status Bar บนหน้าปก */}
        <div className="px-4 sm:px-5 py-3 bg-white border-t border-gray-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            {isEffectiveCompleted ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200/90 font-semibold">
                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                <span>อ่านเอกสารครบทุกหน้าแล้ว สามารถไปบทเรียนถัดไปได้</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-50 text-amber-800 border border-amber-200/80 font-semibold">
                <Lock size={13} className="shrink-0" />
                <span>
                  กรุณากด &apos;เปิดอ่านเอกสาร PDF&apos;
                  และอ่านให้ครบทุกหน้าเพื่อปลดล็อก
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {hasNextLesson && onNextLesson ? (
              <button
                type="button"
                disabled={!isEffectiveCompleted}
                onClick={() => {
                  if (!isEffectiveCompleted) return;
                  onNextLesson();
                }}
                title={
                  isEffectiveCompleted
                    ? "ไปยังบทเรียนถัดไป"
                    : nextLessonLockedTooltip
                }
                className={
                  isEffectiveCompleted
                    ? "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold shadow-xs transition-all cursor-pointer"
                    : "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gray-200 text-gray-400 border border-gray-200 text-xs sm:text-sm font-bold cursor-not-allowed"
                }
              >
                {!isEffectiveCompleted && (
                  <Lock size={13} className="shrink-0" />
                )}
                <span>ถัดไป</span>
                <ArrowRight size={14} className="shrink-0" />
              </button>
            ) : canTakeQuiz && onOpenQuiz ? (
              <button
                type="button"
                disabled={!canOpenQuizNow}
                onClick={() => {
                  if (!canOpenQuizNow) return;
                  onOpenQuiz();
                }}
                title={
                  canOpenQuizNow
                    ? "ทำแบบทดสอบหลังเรียน"
                    : nextLessonLockedTooltip
                }
                className={
                  canOpenQuizNow
                    ? "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold shadow-xs transition-all cursor-pointer"
                    : "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gray-200 text-gray-400 border border-gray-200 text-xs sm:text-sm font-bold cursor-not-allowed"
                }
              >
                {canOpenQuizNow ? (
                  <Sparkles size={14} className="shrink-0" />
                ) : (
                  <Lock size={13} className="shrink-0" />
                )}
                <span>ถัดไป • ทำแบบทดสอบ</span>
                <ArrowRight size={14} className="shrink-0" />
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Dark Fullscreen Modal (แสดงเมื่อกดเปิดอ่านเอกสาร PDF) */}
      {isDocumentOpened &&
        typeof document !== "undefined" &&
        createPortal(darkFullscreenModal, document.body)}

      {/* หน้าต่าง Pop-up คำแนะนำก่อนเริ่มอ่าน (แสดงเมื่อยังไม่จบบทเรียน) */}
      {isDocumentOpened &&
        showIntroModal &&
        !isEffectiveCompleted &&
        typeof document !== "undefined" &&
        createPortal(introModalContent, document.body)}
    </>
  );
}
