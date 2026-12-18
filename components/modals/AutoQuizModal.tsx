"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Award,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  RotateCcw,
  AlertCircle,
  GraduationCap,
  HelpCircle,
} from "lucide-react";
import {
  DEFAULT_PASSING_SCORE,
  resolveCoursePassingScore,
  type Quiz,
  type QuizSubmitResult,
} from "../../lib/types";

export type PublicQuizQuestion = Omit<Quiz, "answer">;

export interface AutoQuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  courseTitle: string;
  passingScore?: number;
  questions: PublicQuizQuestion[];
  answers: Record<number, number>;
  onSelectAnswer: (questionIndex: number, optionIndex: number) => void;
  busy: boolean;
  result: QuizSubmitResult | null;
  onSubmit: () => void | Promise<void>;
  onRetry: () => void;
  onGoToCertificate: () => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

export default function AutoQuizModal({
  isOpen,
  onClose,
  courseTitle,
  passingScore,
  questions,
  answers,
  onSelectAnswer,
  busy,
  result,
  onSubmit,
  onRetry,
  onGoToCertificate,
}: AutoQuizModalProps) {
  // ป้องกันการเลื่อนพื้นหลังขณะเปิด Modal และรองรับกด Esc เพื่อปิด
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || questions.length === 0 || typeof document === "undefined") {
    return null;
  }

  const totalQuestions = questions.length;
  const answeredCount = questions.reduce(
    (count, _, idx) => (typeof answers[idx] === "number" ? count + 1 : count),
    0,
  );
  const allAnswered = answeredCount === totalQuestions;
  const answerProgressPct = Math.round((answeredCount / totalQuestions) * 100);
  const effectivePassingScore = resolveCoursePassingScore({
    passingScore: passingScore ?? DEFAULT_PASSING_SCORE,
  });
  const resultPassingScore =
    result?.passingScore ?? result?.passThreshold ?? effectivePassingScore;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="แบบทดสอบหลังเรียน"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-emerald-100 overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-150">
        {/* =================================================================
            1. Header: ข้อความยินดี + จำนวนข้อสอบจริงแบบ Dynamic + ปุ่มปิด X
           ================================================================= */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-50 via-teal-50/60 to-white border-b border-emerald-100/80 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Sparkles size={19} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                    แบบทดสอบทั้งหมด {totalQuestions} ข้อ
                  </span>
                  <span className="text-[11px] font-medium text-gray-500">
                    เกณฑ์ผ่าน {effectivePassingScore}%
                  </span>
                </div>
                <h2 className="m-0 mt-1 text-base sm:text-lg font-bold text-gray-900 leading-snug">
                  เรียนครบทุกบทเรียนแล้ว! มาทำแบบทดสอบหลังเรียนกัน
                </h2>
                <p className="m-0 mt-0.5 text-xs text-gray-500 truncate">
                  หลักสูตร: {courseTitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-white/80 hover:bg-gray-100 text-gray-400 hover:text-gray-700 border border-gray-200/80 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              title="ปิดหน้าต่างเพื่อทบทวนบทเรียนก่อน"
              aria-label="ปิดหน้าต่างแบบทดสอบ"
            >
              <X size={16} />
            </button>
          </div>

          {/* แถบความคืบหน้าการทำข้อสอบ (แสดงระหว่างทำข้อสอบ) */}
          {!result && (
            <div className="mt-3 pt-3 border-t border-emerald-100/80">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-semibold text-gray-700">
                  ความคืบหน้าการตอบคำถาม
                </span>
                <span className="font-bold text-emerald-700 tabular-nums">
                  ตอบแล้ว {answeredCount} / {totalQuestions} ข้อ
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-emerald-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${answerProgressPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* =================================================================
            2. Body: รายการคำถามทั้งหมดแบบ Dynamic หรือ หน้าสรุปคะแนนผลสอบ
           ================================================================= */}
        <div className="p-5 max-h-[70vh] overflow-y-auto bg-gray-50/50 space-y-4">
          {result ? (
            /* หน้าสรุปผลการสอบภายใน Modal */
            <div className="py-4 px-2 sm:px-6 text-center flex flex-col items-center">
              <div
                className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 shadow-sm border ${
                  result.passed
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-amber-50 text-amber-600 border-amber-200"
                }`}
              >
                {result.passed ? (
                  <Award size={34} />
                ) : (
                  <AlertCircle size={34} />
                )}
              </div>

              <span
                className={`px-3 py-1 rounded-full text-xs font-bold mb-2 ${
                  result.passed
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {result.passed
                  ? "ผ่านการประเมินเรียบร้อยแล้ว ✓"
                  : `ยังไม่ผ่านเกณฑ์ (ต้องการอย่างน้อย ${resultPassingScore}%)`}
              </span>

              <h3 className="m-0 text-xl sm:text-2xl font-extrabold text-gray-900">
                {result.score} / {result.total} คะแนน
              </h3>
              <p className="m-0 mt-1 text-sm font-semibold text-emerald-700">
                คิดเป็น {result.percent}% (เกณฑ์ผ่าน {resultPassingScore}%)
              </p>

              <p className="m-0 mt-3 text-xs sm:text-sm text-gray-600 max-w-md leading-relaxed">
                {result.passed
                  ? "ยินดีด้วย! คุณผ่านแบบทดสอบหลังเรียนครบตามเกณฑ์ของหลักสูตรแล้ว สามารถรับใบประกาศนียบัตรของคุณได้ทันที"
                  : "ไม่ต้องกังวล คุณสามารถทบทวนเนื้อหาบทเรียนหรือกดทำแบบทดสอบใหม่อีกครั้งได้ทันที"}
              </p>

              <div className="w-full max-w-sm mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                {result.passed ? (
                  <button
                    type="button"
                    onClick={onGoToCertificate}
                    className="w-full sm:flex-1 py-2.5 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold shadow-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <GraduationCap size={17} />
                    <span>รับใบประกาศนียบัตร</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="w-full sm:flex-1 py-2.5 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold shadow-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={15} />
                    <span>ทำแบบทดสอบใหม่อีกครั้ง</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto py-2.5 px-4 rounded-xl bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 ring-1 ring-inset ring-gray-200 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  {result.passed ? "ปิดหน้าต่าง" : "กลับไปทบทวนบทเรียน"}
                </button>
              </div>
            </div>
          ) : (
            /* วนลูปแสดงข้อสอบทั้งหมดตามจำนวนจริงในคอร์ส */
            questions.map((qItem, qIdx) => {
              const selectedOpt = answers[qIdx];
              const isAnswered = typeof selectedOpt === "number";

              return (
                <div
                  key={qIdx}
                  className={`p-4 rounded-2xl bg-white border shadow-2xs transition-colors ${
                    isAnswered
                      ? "border-emerald-200/90"
                      : "border-gray-200/80"
                  }`}
                >
                  <div className="flex items-start gap-2.5 mb-3">
                    <span
                      className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                        isAnswered
                          ? "bg-emerald-700 text-white"
                          : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      }`}
                    >
                      {qIdx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="text-[11px] font-semibold text-gray-400 block mb-0.5">
                        คำถามข้อที่ {qIdx + 1} จาก {totalQuestions}
                      </span>
                      <h4 className="m-0 text-sm sm:text-[15px] font-bold text-gray-900 leading-snug">
                        {qItem.question}
                      </h4>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {qItem.options.map((optText, optIdx) => {
                      const isPicked = selectedOpt === optIdx;
                      return (
                        <label
                          key={optIdx}
                          className={`flex items-center gap-3 p-3 rounded-xl border text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                            isPicked
                              ? "bg-emerald-50/90 border-emerald-500 text-emerald-950 font-semibold ring-1 ring-emerald-500/20"
                              : "bg-white border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-emerald-300"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`auto-quiz-q-${qIdx}`}
                            className="sr-only"
                            checked={isPicked}
                            onChange={() => onSelectAnswer(qIdx, optIdx)}
                          />
                          <span
                            className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                              isPicked
                                ? "bg-emerald-700 text-white"
                                : "bg-gray-100 text-gray-500"
                            }`}
                          >
                            {OPTION_LETTERS[optIdx] ?? optIdx + 1}
                          </span>
                          <span className="flex-1 leading-snug">{optText}</span>
                          {isPicked && (
                            <CheckCircle2
                              size={16}
                              className="text-emerald-600 shrink-0"
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* =================================================================
            3. Footer: ปุ่ม "ส่งคำตอบ" (ล็อกจนกว่าจะตอบครบทุกข้อ)
           ================================================================= */}
        {!result && (
          <div className="px-5 py-3.5 bg-white border-t border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <HelpCircle size={14} className="text-emerald-600 shrink-0" />
              <span>
                {allAnswered
                  ? "ตอบครบทุกข้อแล้ว พร้อมส่งคำตอบเพื่อตรวจคะแนน"
                  : `ยังเหลืออีก ${totalQuestions - answeredCount} ข้อที่ยังไม่ได้เลือกคำตอบ`}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-gray-50 text-gray-600 border border-gray-200 ring-1 ring-inset ring-gray-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                ทำภายหลัง
              </button>
              <button
                type="button"
                disabled={!allAnswered || busy}
                onClick={() => void onSubmit()}
                className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all ${
                  allAnswered && !busy
                    ? "bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                    : "bg-gray-200 text-gray-500 cursor-not-allowed shadow-none"
                }`}
              >
                <span>{busy ? "กำลังตรวจคำตอบ..." : "ส่งคำตอบ"}</span>
                {!busy && <ArrowRight size={15} />}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
