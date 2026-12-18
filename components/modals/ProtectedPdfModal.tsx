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
} from "lucide-react";
import { formatFileSize } from "../../lib/types";
import { buildPdfProxyFetchUrl } from "../../lib/pdf-progress";

export interface ProtectedPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  pdfUrl: string;
  title: string;
  fileName?: string;
  fileSize?: number;
}

interface PdfPageCanvasProps {
  pdfDoc: any;
  pageNumber: number;
  scale: number;
  containerWidth: number;
  onVisible?: (pageNumber: number) => void;
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  scale,
  containerWidth,
  onVisible,
}: PdfPageCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderedSize, setRenderedSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel?: () => void; promise: Promise<void> } | null =
      null;

    async function renderPage() {
      if (!pdfDoc || !canvasRef.current) return;
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        // คำนวณความกว้างให้พอดีหน้าจอ (รองรับทั้งมือถือและ Desktop) แล้วคูณด้วย scale ที่ผู้ใช้ซูม
        const maxBaseWidth = Math.max(260, Math.min(containerWidth - 32, 860));
        const fitScale = maxBaseWidth / baseViewport.width;
        const effectiveScale = Math.max(0.5, fitScale * scale);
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
        renderTask = task;
        await task.promise;
      } catch (err: any) {
        if (err?.name !== "RenderingCancelledException" && !cancelled) {
          console.warn(`PDF page ${pageNumber} render warning:`, err);
        }
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
      } catch {
        // ignore cancel error
      }
    };
  }, [pdfDoc, pageNumber, scale, containerWidth]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || !onVisible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.45) {
            onVisible(pageNumber);
          }
        }
      },
      { threshold: [0.45] },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [pageNumber, onVisible]);

  return (
    <div
      ref={wrapperRef}
      data-pdf-page={pageNumber}
      className="relative mx-auto bg-white rounded-xl shadow-lg overflow-hidden select-none border border-slate-700/40"
      style={
        renderedSize
          ? { width: renderedSize.width, minHeight: renderedSize.height }
          : { width: "100%", maxWidth: 820, minHeight: 420 }
      }
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="block pointer-events-none select-none"
      />

      {/* ชั้นป้องกันการคลิกขวา / บันทึกรูปภาพ และลายน้ำบางๆ */}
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

      {/* เลขหน้ามุมขวาล่าง */}
      <span className="absolute bottom-2 right-2.5 z-20 px-2 py-0.5 rounded-md bg-slate-900/70 text-white text-[10px] font-semibold backdrop-blur-xs select-none pointer-events-none">
        หน้า {pageNumber}
      </span>
    </div>
  );
}

export default function ProtectedPdfModal({
  isOpen,
  onClose,
  pdfUrl,
  title,
  fileName,
  fileSize,
}: ProtectedPdfModalProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1);
  const [containerWidth, setContainerWidth] = useState(860);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const displayFileName =
    fileName || pdfUrl.split("/").pop() || `${title || "เอกสารบทเรียน"}.pdf`;
  const formattedSize = formatFileSize(fileSize);

  // ป้องกันคีย์ลัดบันทึก/พิมพ์ (Ctrl+S, Cmd+S, Ctrl+P, Cmd+P) และรองรับกด Esc เพื่อปิด
  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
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

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
    };
  }, [isOpen, onClose]);

  // ตรวจจับความกว้างพื้นที่แสดงผลเพื่อปรับขนาดหน้ากระดาษให้พอดีจออัตโนมัติ
  useEffect(() => {
    if (!isOpen) return;
    const updateWidth = () => {
      if (scrollContainerRef.current) {
        setContainerWidth(scrollContainerRef.current.clientWidth || 860);
      } else {
        setContainerWidth(window.innerWidth);
      }
    };
    updateWidth();
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, [isOpen]);

  // โหลดเอกสาร PDF ผ่าน pdfjs-dist และเรนเดอร์บน Canvas (ไม่ใช้ iframe และไม่มีปุ่มดาวน์โหลด)
  useEffect(() => {
    if (!isOpen || !pdfUrl) return;
    let cancelled = false;
    let loadedDoc: any = null;

    async function loadDocument() {
      setLoading(true);
      setErrorMsg(null);
      setPdfDoc(null);
      setNumPages(0);
      setCurrentPage(1);
      setScale(1);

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

        let res = await fetch(buildPdfProxyFetchUrl(pdfUrl), {
          credentials: "same-origin",
          headers,
        });
        if (!res.ok && pdfUrl.startsWith("/")) {
          res = await fetch(pdfUrl, { credentials: "same-origin", headers });
        }
        if (!res.ok) {
          throw new Error(`ไม่สามารถเปิดเอกสารได้ (HTTP ${res.status})`);
        }
        const arrayBuffer = await res.arrayBuffer();
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(arrayBuffer),
          cMapUrl: "/pdfjs/cmaps/",
          cMapPacked: true,
          standardFontDataUrl: "/pdfjs/standard_fonts/",
        });
        loadedDoc = await loadingTask.promise;
        if (cancelled) {
          await loadedDoc.destroy?.();
          return;
        }
        setPdfDoc(loadedDoc);
        setNumPages(loadedDoc.numPages || 0);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "ไม่สามารถโหลดเอกสาร PDF นี้ได้ กรุณาลองใหม่อีกครั้ง",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadDocument();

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
  }, [isOpen, pdfUrl]);

  const jumpToPage = useCallback(
    (targetPage: number) => {
      const clamped = Math.max(1, Math.min(numPages || 1, targetPage));
      setCurrentPage(clamped);
      const container = scrollContainerRef.current;
      if (!container) return;
      const el = container.querySelector<HTMLElement>(
        `[data-pdf-page="${clamped}"]`,
      );
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [numPages],
  );

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] bg-slate-950/90 backdrop-blur-xs flex flex-col select-none print:hidden animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label={`อ่านเอกสาร ${title}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* แถบเครื่องมือด้านบน (View-Only Toolbar: ไม่มีปุ่มดาวน์โหลดและไม่มีปุ่มพิมพ์) */}
      <div className="px-3 sm:px-5 py-3 bg-slate-900 border-b border-slate-800 text-white flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        {/* ซ้าย: ชื่อเอกสารและป้ายอ่านอย่างเดียว */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center justify-center shrink-0">
            <FileText size={16} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="m-0 text-xs sm:text-sm font-bold text-white truncate">
                {title || displayFileName}
              </h3>
              <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/25 text-[10px] font-semibold shrink-0">
                <Lock size={10} />
                <span>อ่านอย่างเดียว · ห้ามดาวน์โหลด</span>
              </span>
            </div>
            <p className="m-0 text-[11px] text-slate-400 truncate">
              {displayFileName}
              {formattedSize ? ` · ${formattedSize}` : ""}
            </p>
          </div>
        </div>

        {/* ขวา: ปุ่มควบคุมหน้า, ซูมเข้า-ออก และปุ่มปิด */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {numPages > 0 && (
            <div className="flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-xl px-1.5 py-1">
              <button
                type="button"
                onClick={() => jumpToPage(currentPage - 1)}
                disabled={currentPage <= 1}
                className="w-6 h-6 rounded-lg text-slate-200 hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                title="หน้าก่อนหน้า"
                aria-label="หน้าก่อนหน้า"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="text-[11px] font-semibold text-slate-200 px-1.5 tabular-nums whitespace-nowrap">
                {currentPage} / {numPages}
              </span>
              <button
                type="button"
                onClick={() => jumpToPage(currentPage + 1)}
                disabled={currentPage >= numPages}
                className="w-6 h-6 rounded-lg text-slate-200 hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                title="หน้าถัดไป"
                aria-label="หน้าถัดไป"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}

          <div className="flex items-center gap-0.5 bg-slate-800 border border-slate-700 rounded-xl px-1.5 py-1">
            <button
              type="button"
              onClick={() =>
                setScale((s) => Math.max(0.6, Number((s - 0.15).toFixed(2))))
              }
              className="w-6 h-6 rounded-lg text-slate-200 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
              title="ย่อหน้ากระดาษ"
              aria-label="ย่อหน้ากระดาษ"
            >
              <ZoomOut size={14} />
            </button>
            <span className="text-[11px] font-semibold text-slate-200 px-1.5 min-w-[42px] text-center tabular-nums">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))
              }
              className="w-6 h-6 rounded-lg text-slate-200 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
              title="ขยายหน้ากระดาษ"
              aria-label="ขยายหน้ากระดาษ"
            >
              <ZoomIn size={14} />
            </button>
            {scale !== 1 && (
              <button
                type="button"
                onClick={() => setScale(1)}
                className="w-6 h-6 rounded-lg text-slate-300 hover:bg-slate-700 flex items-center justify-center cursor-pointer ml-0.5"
                title="รีเซ็ตขนาดพอดีหน้าจอ"
                aria-label="รีเซ็ตขนาดพอดีหน้าจอ"
              >
                <RotateCcw size={12} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white border border-slate-700 hover:border-rose-500 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
            aria-label="ปิดหน้าต่างอ่านเอกสาร"
          >
            <X size={15} />
            <span className="hidden sm:inline">ปิด</span>
          </button>
        </div>
      </div>

      {/* พื้นที่แสดงหน้าเอกสาร PDF แบบ Canvas */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-auto bg-slate-900/95 p-3 sm:p-6 space-y-4 sm:space-y-6"
        onContextMenu={(e) => e.preventDefault()}
      >
        {loading && (
          <div className="h-full min-h-[300px] flex flex-col items-center justify-center gap-3 text-slate-300">
            <Loader2 size={32} className="animate-spin text-emerald-400" />
            <p className="m-0 text-sm font-semibold">กำลังเปิดเอกสาร PDF...</p>
            <p className="m-0 text-xs text-slate-400">
              แสดงผลในโหมดอ่านอย่างเดียว (ไม่อนุญาตให้ดาวน์โหลด)
            </p>
          </div>
        )}

        {!loading && errorMsg && (
          <div className="max-w-md mx-auto mt-12 p-6 rounded-2xl bg-slate-800 border border-rose-500/30 text-center space-y-3">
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
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              กลับไปหน้าบทเรียน
            </button>
          </div>
        )}

        {!loading && !errorMsg && pdfDoc && numPages > 0 && (
          <div className="flex flex-col items-center gap-4 sm:gap-6 pb-8">
            {Array.from({ length: numPages }, (_, idx) => (
              <PdfPageCanvas
                key={idx + 1}
                pdfDoc={pdfDoc}
                pageNumber={idx + 1}
                scale={scale}
                containerWidth={containerWidth}
                onVisible={setCurrentPage}
              />
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
