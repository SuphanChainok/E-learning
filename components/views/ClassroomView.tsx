"use client";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  ChevronLeft,
  Check,
  CheckCircle2,
  Play,
  ArrowRight,
  Clock,
  User,
  Sparkles,
  Lock,
  BookOpen,
  Lightbulb,
  ShieldCheck,
  GraduationCap,
  Building2,
  FileText,
  ClipboardCheck,
  RotateCcw,
} from "lucide-react";
import {
  COMPANIES_INFO,
  type Company,
  type PublicCourse,
  type PublicUser,
  type Progress,
  type VideoProgress,
  type PdfProgress,
  type QuizSubmitResult,
  formatFileSize,
  resolveCoursePassingScore,
} from "../../lib/types";
import { useCompany } from "../../lib/company-context";
import {
  formatLessonContent,
  formatLessonTitle,
} from "../../lib/lesson-format";
import { isGoogleDriveVideoUrl } from "../../lib/video-url";
import VideoPlayer from "../../app/video-player";
import PdfLessonViewer, { type PdfReadingState } from "./PdfLessonViewer";
import ProtectedPdfModal from "../modals/ProtectedPdfModal";
import AutoQuizModal from "../modals/AutoQuizModal";

export interface ClassroomViewProps {
  user?: PublicUser | null;
  selected: PublicCourse;
  setSelected: (course: PublicCourse | null) => void;
  lesson: number;
  setLesson: (index: number) => void;
  busy: boolean;
  answer: number | null;
  setAnswer: (ans: number | null) => void;
  quizResult: string;
  pFor: (id: string) => Progress | undefined;
  videoFor: (courseId: string, lessonId: string) => VideoProgress | undefined;
  updateVideoProgress: (video: VideoProgress) => void;
  pdfFor?: (courseId: string, lessonId: string) => PdfProgress | undefined;
  updatePdfProgress?: (pdf: PdfProgress) => void;
  percent: (c: PublicCourse) => number;
  complete: () => void | Promise<void>;
  submitQuiz: (
    submittedAnswers?: number[],
  ) => Promise<QuizSubmitResult | null> | void;
  onOpenCertificate?: (course: PublicCourse) => void;
  notify: (e: unknown) => void;
}

type ClassroomTab = "details" | "quiz";

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

export default function ClassroomView({
  selected,
  setSelected,
  lesson,
  setLesson,
  busy,
  setAnswer,
  quizResult,
  pFor,
  videoFor,
  updateVideoProgress,
  pdfFor,
  updatePdfProgress,
  percent,
  complete,
  submitQuiz,
  onOpenCertificate,
}: ClassroomViewProps) {
  const { activeCompany, companyInfo } = useCompany();
  const courseCompany = (selected.company || activeCompany || "AGE") as Company;
  const courseCompanyInfo = COMPANIES_INFO[courseCompany] || companyInfo;

  // State สำหรับระบบ Tabs ด้านล่าง Video/PDF (เหลือเฉพาะ 'details' | 'quiz')
  const [activeTab, setActiveTab] = useState<ClassroomTab>("details");
  const [attachmentReaderOpen, setAttachmentReaderOpen] = useState(false);

  // State สำหรับ Auto-Popup Quiz Modal และซิงก์คำตอบ/คะแนนกับแท็บ "แบบทดสอบ"
  const [showAutoQuizModal, setShowAutoQuizModal] = useState(false);
  const [isPdfReaderOpen, setIsPdfReaderOpen] = useState(false);
  const [pdfReadingState, setPdfReadingState] =
    useState<PdfReadingState | null>(null);
  const [quizLockNotice, setQuizLockNotice] = useState<string | null>(null);
  const quizLockNoticeTimerRef = useRef<number | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizSubmitResult, setQuizSubmitResult] =
    useState<QuizSubmitResult | null>(null);
  const hasAutoOpenedQuizRef = useRef(false);

  const courseQuizList = useMemo(
    () =>
      Array.isArray(selected.quizzes) && selected.quizzes.length > 0
        ? selected.quizzes
        : selected.quiz && selected.quiz.question
          ? [selected.quiz]
          : [],
    [selected.quizzes, selected.quiz],
  );

  const currentLesson = selected.lessons[lesson] ?? selected.lessons[0];
  const courseProgressObj = pFor(selected.id);
  const courseProgress = percent(selected);
  const completedIds = courseProgressObj?.completed ?? [];
  const isCoursePassed = Boolean(courseProgressObj?.passed);
  const isCurrentCompleted = completedIds.includes(currentLesson.id);
  const currentVideoProgress = videoFor(selected.id, currentLesson.id);
  const currentPdfProgress = pdfFor?.(selected.id, currentLesson.id);
  const currentLessonDurationSec =
    currentLesson.videoDurationSeconds ?? currentLesson.minutes * 60;
  const isCurrentPdf =
    currentLesson.type === "pdf" ||
    (!currentLesson.videoUrl && Boolean(currentLesson.pdfUrl));
  const isCurrentVideo = !isCurrentPdf && Boolean(currentLesson.videoUrl?.trim());
  const isCurrentGoogleDriveVideo =
    isCurrentVideo && isGoogleDriveVideoUrl(currentLesson.videoUrl);
  const currentWatchedPct = isCurrentGoogleDriveVideo
    ? isCurrentCompleted
      ? 100
      : 0
    : isCurrentVideo
      ? Math.min(
          100,
          Math.floor(
            ((currentVideoProgress?.maxWatchedTime ?? 0) /
              Math.max(1, currentLessonDurationSec)) *
              100,
          ),
        )
      : isCurrentPdf
        ? isCurrentCompleted
          ? 100
          : (currentPdfProgress?.progressPercent ?? 0)
        : isCurrentCompleted
          ? 100
          : 0;
  const cleanedLessonTitle = formatLessonTitle(currentLesson.title, lesson);
  const cleanedLessonContent = formatLessonContent(currentLesson.content);
  const completedLessonSet = useMemo(
    () => new Set(completedIds),
    [completedIds],
  );
  const completedLessonsInCourseCount = selected.lessons.filter((l) =>
    completedLessonSet.has(l.id),
  ).length;
  const remainingLessons = Math.max(
    0,
    selected.lessons.length - completedLessonsInCourseCount,
  );

  // ตรวจสอบอย่างเคร่งครัดว่าทุกบทเรียนในคอร์สอยู่ใน completedIds จริง (ห้ามอาศัยแค่ .length หรือ courseProgress)
  const isAllLessonsCompleted =
    selected.lessons.length > 0 &&
    selected.lessons.every((l) => {
      const isLessonPdf = l.type === "pdf" || (!l.videoUrl && Boolean(l.pdfUrl));
      if (isLessonPdf) {
        const pdfProg = pdfFor?.(selected.id, l.id);
        if (pdfProg) {
          return (
            pdfProg.completed === true &&
            pdfProg.totalPages > 0 &&
            pdfProg.completedPages.length >= pdfProg.totalPages
          );
        }
        return completedLessonSet.has(l.id);
      }
      return completedLessonSet.has(l.id);
    });

  const isCurrentPdfCompletedStrict = Boolean(
    currentPdfProgress
      ? currentPdfProgress.completed === true &&
          currentPdfProgress.totalPages > 0 &&
          currentPdfProgress.completedPages.length >=
            currentPdfProgress.totalPages
      : isCurrentCompleted,
  );
  const isQuizLocked = Boolean(
    !isAllLessonsCompleted || (isCurrentPdf && !isCurrentPdfCompletedStrict),
  );

  // รีเซ็ตสถานะการอ่าน PDF และแจ้งเตือนล็อกแบบทดสอบเมื่อเปลี่ยนบทเรียน
  useEffect(() => {
    setPdfReadingState(null);
    setQuizLockNotice(null);
  }, [selected.id, currentLesson.id]);

  // หากแบบทดสอบยังถูกล็อกอยู่ ห้ามค้างอยู่ที่แท็บแบบทดสอบ และห้ามเปิด AutoQuizModal เด็ดขาด
  useEffect(() => {
    if (isQuizLocked) {
      if (activeTab === "quiz") {
        setActiveTab("details");
      }
      if (showAutoQuizModal) {
        setShowAutoQuizModal(false);
      }
    } else if (quizLockNotice) {
      setQuizLockNotice(null);
    }
  }, [isQuizLocked, activeTab, showAutoQuizModal, quizLockNotice]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && quizLockNoticeTimerRef.current) {
        window.clearTimeout(quizLockNoticeTimerRef.current);
      }
    };
  }, []);

  const triggerQuizLockedNotice = useCallback(() => {
    const msg =
      isCurrentPdf && !isCurrentPdfCompletedStrict
        ? pdfReadingState && pdfReadingState.totalPages > 0
          ? `กรุณาเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบได้ (อ่านเอกสารครบแล้ว ${pdfReadingState.completedPagesCount}/${pdfReadingState.totalPages} หน้า)`
          : "กรุณาเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบได้ (กรุณาอ่านเอกสาร PDF ให้ครบทุกหน้าก่อน)"
        : `กรุณาเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบได้ (เรียนแล้ว ${completedLessonsInCourseCount}/${selected.lessons.length} บท)`;
    setQuizLockNotice(msg);
    if (typeof window !== "undefined") {
      if (quizLockNoticeTimerRef.current) {
        window.clearTimeout(quizLockNoticeTimerRef.current);
      }
      quizLockNoticeTimerRef.current = window.setTimeout(() => {
        setQuizLockNotice(null);
      }, 5000);
    }
  }, [
    isCurrentPdf,
    isCurrentPdfCompletedStrict,
    pdfReadingState,
    completedLessonsInCourseCount,
    selected.lessons.length,
  ]);

  const openQuizIfEligible = useCallback(() => {
    if (isQuizLocked || !isAllLessonsCompleted) {
      triggerQuizLockedNotice();
      return;
    }
    setShowAutoQuizModal(true);
  }, [isQuizLocked, isAllLessonsCompleted, triggerQuizLockedNotice]);

  // รีเซ็ตสถานะแบบทดสอบเมื่อเปลี่ยนคอร์สเรียน
  useEffect(() => {
    hasAutoOpenedQuizRef.current = false;
    setShowAutoQuizModal(false);
    setQuizAnswers({});
    setQuizSubmitResult(null);
  }, [selected.id]);

  // Auto-Trigger Logic: เด้งหน้าต่างแบบทดสอบหลังเรียนอัตโนมัติ (Delay 500ms) เมื่อเรียนครบ 100% ทุกบทเรียนจริงและปิดหน้าต่างอ่านแล้วเท่านั้น
  useEffect(() => {
    if (
      !isQuizLocked &&
      isAllLessonsCompleted &&
      (!isCurrentPdf || isCurrentPdfCompletedStrict) &&
      !isPdfReaderOpen &&
      courseQuizList.length > 0 &&
      !isCoursePassed &&
      !hasAutoOpenedQuizRef.current
    ) {
      const timer = window.setTimeout(() => {
        hasAutoOpenedQuizRef.current = true;
        setShowAutoQuizModal(true);
      }, 500);
      return () => window.clearTimeout(timer);
    }
  }, [
    isQuizLocked,
    isAllLessonsCompleted,
    isCurrentPdf,
    isCurrentPdfCompletedStrict,
    isPdfReaderOpen,
    courseQuizList.length,
    isCoursePassed,
  ]);

  const handleSelectQuizAnswer = useCallback(
    (questionIdx: number, optionIdx: number) => {
      setQuizAnswers((prev) => ({ ...prev, [questionIdx]: optionIdx }));
      if (questionIdx === 0) {
        setAnswer(optionIdx);
      }
      if (quizSubmitResult && !quizSubmitResult.passed) {
        setQuizSubmitResult(null);
      }
    },
    [setAnswer, quizSubmitResult],
  );

  const handleSubmitAllQuiz = useCallback(async () => {
    if (isQuizLocked || !isAllLessonsCompleted) {
      triggerQuizLockedNotice();
      return;
    }
    if (courseQuizList.length === 0) return;
    const orderedAnswers = courseQuizList.map((_, idx) =>
      typeof quizAnswers[idx] === "number" ? quizAnswers[idx] : -1,
    );
    if (orderedAnswers.some((a) => a < 0)) return;
    const res = await submitQuiz(orderedAnswers);
    if (res) {
      setQuizSubmitResult(res);
    }
  }, [
    isQuizLocked,
    isAllLessonsCompleted,
    triggerQuizLockedNotice,
    courseQuizList,
    quizAnswers,
    submitQuiz,
  ]);

  const handleRetryQuiz = useCallback(() => {
    setQuizAnswers({});
    setAnswer(null);
    setQuizSubmitResult(null);
  }, [setAnswer]);

  const handleGoToCertificate = useCallback(() => {
    setShowAutoQuizModal(false);
    if (onOpenCertificate) {
      onOpenCertificate(selected);
      return;
    }
    if (typeof window !== "undefined") {
      window.location.href = "/?view=certificates";
    }
  }, [onOpenCertificate, selected]);

  const quizAnsweredCount = courseQuizList.reduce(
    (sum, _, idx) => (typeof quizAnswers[idx] === "number" ? sum + 1 : sum),
    0,
  );
  const allQuizAnswered =
    courseQuizList.length > 0 && quizAnsweredCount === courseQuizList.length;

  // Radial progress gauge geometry
  const dialRadius = 18;
  const dialCircumference = 2 * Math.PI * dialRadius;
  const dialOffset =
    dialCircumference - (dialCircumference * Math.min(100, courseProgress)) / 100;

  const TABS: { id: ClassroomTab; label: string }[] = [
    { id: "details", label: "รายละเอียด" },
    { id: "quiz", label: "แบบทดสอบ" },
  ];

  return (
    <div className="classroom-page bg-slate-50/70 pb-14 max-w-5xl mx-auto">
      {/* =================================================================
          1. ส่วนบน (Header & Video) - กระชับและพร้อมใช้งานบน Mobile
         ================================================================= */}
      <header className="classroom-header mb-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <button
            type="button"
            className="classroom-back-btn group inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer"
            onClick={() => setSelected(null)}
          >
            <ChevronLeft
              size={15}
              className="transition-transform group-hover:-translate-x-0.5"
            />
            ย้อนกลับไปหน้ารวมคอร์ส
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200/80 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
              <Sparkles size={12} className="text-emerald-600" />
              {selected.category || "หลักสูตรทั่วไป"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200/90 px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs">
              <Building2 size={12} className="text-emerald-700" />
              {courseCompanyInfo.shortName} ({courseCompanyInfo.badge})
            </span>
          </div>
        </div>

        {/* Header Card ลด Padding ลงเป็น p-3.5 sm:p-4 เพื่อประหยัดพื้นที่ */}
        <div className="classroom-header-content relative overflow-hidden bg-gradient-to-br from-white via-white to-emerald-50/40 rounded-2xl p-3.5 sm:p-4 border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-2xl min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase text-emerald-700 mb-1">
              <span>{courseCompanyInfo.headerSubtitle}</span>
              {selected.level && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-500 font-semibold">
                    {selected.level}
                  </span>
                </>
              )}
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 tracking-tight leading-snug m-0">
              {selected.title}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-y-1 gap-x-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                <User size={13} className="text-emerald-700" />
                {selected.instructor}
              </span>
              <span className="text-slate-300">|</span>
              <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                <Clock size={13} className="text-emerald-700" />
                รวม {selected.duration} นาที ({selected.lessons.length} บท)
              </span>
              <span className="text-slate-300">|</span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <CheckCircle2 size={13} />
                สำเร็จ {completedIds.length}/{selected.lessons.length} บท
              </span>
              {courseQuizList.length > 0 && (
                <>
                  <span className="text-slate-300">|</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                    <ClipboardCheck size={13} className="text-amber-600" />
                    เกณฑ์ผ่าน {resolveCoursePassingScore(selected)}%
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="classroom-progress-dial flex items-center gap-2.5 bg-white/95 border border-emerald-200/70 rounded-xl px-3 py-2 shadow-2xs shrink-0">
            <div className="text-right">
              <span className="block text-[10px] font-semibold text-slate-500">
                ความคืบหน้า
              </span>
              <b className="text-base font-black text-emerald-800">
                {courseProgress}%
              </b>
            </div>
            <svg className="w-10 h-10 shrink-0" viewBox="0 0 44 44">
              <defs>
                <linearGradient
                  id="classroom-dial-grad"
                  x1="0"
                  y1="0"
                  x2="1"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#059669" />
                  <stop offset="100%" stopColor="#0D9488" />
                </linearGradient>
              </defs>
              <circle
                cx="22"
                cy="22"
                r={dialRadius}
                fill="transparent"
                stroke="#E2E8F0"
                strokeWidth="4"
              />
              <circle
                cx="22"
                cy="22"
                r={dialRadius}
                fill="transparent"
                stroke="url(#classroom-dial-grad)"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={dialCircumference}
                strokeDashoffset={dialOffset}
                transform="rotate(-90 22 22)"
                style={{ transition: "stroke-dashoffset 0.7s ease" }}
              />
              <text
                x="22"
                y="25"
                textAnchor="middle"
                fill="#065F46"
                fontSize="9"
                fontWeight="800"
              >
                {completedIds.length}/{selected.lessons.length}
              </text>
            </svg>
          </div>
        </div>
      </header>

      {/* พื้นที่สื่อการเรียนด้านบนสุด: แสดง PdfLessonViewer สำหรับบทเรียน PDF หรือ VideoPlayer สำหรับวิดีโอ */}
      {isCurrentPdf && currentLesson.pdfUrl ? (
        <PdfLessonViewer
          key={currentLesson.id}
          courseId={selected.id}
          lessonId={currentLesson.id}
          pdfUrl={currentLesson.pdfUrl}
          title={cleanedLessonTitle}
          fileName={currentLesson.fileName}
          fileSize={currentLesson.fileSize}
          minutes={currentLesson.minutes}
          isCompleted={isCurrentPdfCompletedStrict}
          busy={busy}
          initialProgress={currentPdfProgress}
          hasNextLesson={lesson < selected.lessons.length - 1}
          onNextLesson={() => setLesson(lesson + 1)}
          allLessonsCompleted={isAllLessonsCompleted}
          canTakeQuiz={courseQuizList.length > 0 && !isCoursePassed}
          onOpenQuiz={openQuizIfEligible}
          onProgress={updatePdfProgress}
          onReaderOpenChange={setIsPdfReaderOpen}
          onReadingStateChange={setPdfReadingState}
          onMarkCompleted={complete}
        />
      ) : (
        isCurrentVideo && (
          <div className="space-y-2.5">
            <div className="classroom-video-box rounded-2xl overflow-hidden shadow-lg bg-black border border-slate-900/60">
              <VideoPlayer
                key={currentLesson.id}
                courseId={selected.id}
                lessonId={currentLesson.id}
                src={currentLesson.videoUrl?.trim() || ""}
                durationSeconds={currentLessonDurationSec}
                isLessonCompleted={
                  isCurrentCompleted || Boolean(currentVideoProgress?.completed)
                }
                initialProgress={currentVideoProgress}
                onProgress={updateVideoProgress}
                onError={(err) =>
                  console.warn("Video progress sync warning:", err)
                }
              />
            </div>

            {isCurrentGoogleDriveVideo && (
              <div
                className={
                  "flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border shadow-2xs " +
                  (isCurrentCompleted
                    ? "bg-emerald-50/80 border-emerald-200"
                    : "bg-white border-emerald-200/80")
                }
              >
                <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
                  <CheckCircle2
                    size={16}
                    className={
                      isCurrentCompleted
                        ? "text-emerald-600 shrink-0"
                        : "text-emerald-700 shrink-0"
                    }
                  />
                  <span>
                    {isCurrentCompleted
                      ? "บันทึกสถานะเรียนจบบทนี้เรียบร้อยแล้ว (100%)"
                      : "วิดีโอจาก Google Drive — เมื่อรับชมจบแล้ว กดปุ่มด้านขวาเพื่อบันทึกความคืบหน้าและปลดล็อกแบบทดสอบ"}
                  </span>
                </div>

                {!isCurrentCompleted ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={complete}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <CheckCircle2 size={15} />
                    <span>
                      {busy
                        ? "กำลังบันทึก…"
                        : "ทำเครื่องหมายว่าเรียนจบบทนี้แล้ว"}
                    </span>
                  </button>
                ) : lesson < selected.lessons.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setLesson(lesson + 1)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-xs transition-all cursor-pointer shrink-0"
                  >
                    <span>ไปบทถัดไป</span>
                    <ArrowRight size={14} />
                  </button>
                ) : isAllLessonsCompleted &&
                  courseQuizList.length > 0 &&
                  !isCoursePassed ? (
                  <button
                    type="button"
                    onClick={openQuizIfEligible}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-xs transition-all cursor-pointer shrink-0"
                  >
                    <Sparkles size={14} />
                    <span>ทำแบบทดสอบหลังเรียน ({courseQuizList.length} ข้อ)</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-semibold shrink-0">
                    <CheckCircle2 size={14} />
                    <span>เรียนจบแล้ว ✓</span>
                  </span>
                )}
              </div>
            )}
          </div>
        )
      )}

      {/* =================================================================
          2. ส่วนล่าง (Content Area) - แถบ 2 แท็บแบบ Segmented Control (ไร้ Scrollbar)
         ================================================================= */}
      <div className="mt-4">
        <div
          role="tablist"
          aria-label="แท็บข้อมูลการเรียน"
          className="grid grid-cols-2 gap-1.5 p-1.5 bg-gray-100/80 rounded-2xl w-full sm:max-w-md"
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const isQuizTab = tab.id === "quiz";
            const isTabLocked = isQuizTab && isQuizLocked;
            return (
              <div
                key={tab.id}
                className="w-full"
                title={
                  isTabLocked
                    ? "กรุณาเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบได้"
                    : undefined
                }
                onClick={() => {
                  if (isTabLocked) {
                    triggerQuizLockedNotice();
                  }
                }}
              >
                <button
                  type="button"
                  role="tab"
                  disabled={isTabLocked}
                  aria-selected={isActive}
                  aria-disabled={isTabLocked}
                  onClick={() => {
                    if (isTabLocked) {
                      triggerQuizLockedNotice();
                      return;
                    }
                    setQuizLockNotice(null);
                    setActiveTab(tab.id);
                  }}
                  className={
                    isTabLocked
                      ? "w-full bg-gray-200 text-gray-400 rounded-xl py-2.5 px-4 text-sm font-medium flex items-center justify-center gap-2 transition-all cursor-not-allowed"
                      : isActive
                        ? "w-full bg-emerald-700 text-white shadow-sm rounded-xl py-2.5 px-4 text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
                        : "w-full text-gray-600 hover:text-gray-900 hover:bg-white/60 rounded-xl py-2.5 px-4 text-sm font-medium flex items-center justify-center gap-2 transition-all cursor-pointer"
                  }
                >
                  {isTabLocked ? (
                    <Lock size={15} className="shrink-0" />
                  ) : isQuizTab ? (
                    <ClipboardCheck size={16} className="shrink-0" />
                  ) : (
                    <FileText size={16} className="shrink-0" />
                  )}
                  <span>
                    {tab.label}
                    {isQuizTab && courseQuizList.length > 0
                      ? ` (${courseQuizList.length})`
                      : ""}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {(quizLockNotice || (isQuizLocked && courseQuizList.length > 0)) && (
          <div
            role="alert"
            className="mt-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200/90 text-amber-800 text-xs sm:text-sm font-semibold flex items-center gap-2 animate-in fade-in duration-150"
          >
            <Lock size={15} className="text-amber-600 shrink-0" />
            <span>
              {quizLockNotice ||
                `กรุณาเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบได้ (เรียนแล้ว ${completedLessonsInCourseCount}/${selected.lessons.length} บท)`}
            </span>
          </div>
        )}

        {/* =================================================================
            3. การแสดงผลเนื้อหาตามแท็บที่เลือก ('details' | 'quiz')
           ================================================================= */}

        {/* แท็บที่ 1: รายละเอียด (Lesson Details Card) */}
        {activeTab === "details" && (
          <section className="classroom-lesson-card bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-gray-100 mt-3 flex flex-col gap-3.5">
            {/* กลุ่ม Tags ด้านบน */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 bg-gray-50 text-gray-600 rounded-full text-xs font-medium">
                บทที่ {lesson + 1} จาก {selected.lessons.length}
              </span>
              <span className="px-2.5 py-1 bg-gray-50 text-gray-600 rounded-full text-xs font-medium inline-flex items-center gap-1">
                <Clock size={12} className="text-gray-400" />
                {currentLesson.minutes} นาที
              </span>

              {isCurrentPdf ? (
                <span
                  className={
                    "ml-auto px-2.5 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 " +
                    (isCurrentCompleted
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-rose-50 text-rose-700 border border-rose-200/80")
                  }
                >
                  {isCurrentCompleted ? (
                    <>
                      <CheckCircle2 size={12} className="text-emerald-600" />
                      อ่านเอกสารจบแล้ว ✓ (100%)
                    </>
                  ) : (
                    <>
                      <FileText size={12} className="text-rose-600" />
                      เอกสาร PDF · {currentWatchedPct}%
                    </>
                  )}
                </span>
              ) : (
                isCurrentVideo && (
                  <span
                    className={
                      "ml-auto px-2.5 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 " +
                      (currentVideoProgress?.completed || isCurrentCompleted
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                        : "bg-gray-50 text-gray-600")
                    }
                  >
                    {currentVideoProgress?.completed || isCurrentCompleted ? (
                      <>
                        <CheckCircle2 size={12} className="text-emerald-600" />
                        รับชมวิดีโอครบแล้ว 100%
                      </>
                    ) : isCurrentGoogleDriveVideo ? (
                      <>
                        <Play size={11} className="text-emerald-600" />
                        วิดีโอ Google Drive · กดยืนยันเมื่อดูจบ
                      </>
                    ) : (
                      <>
                        <Play size={11} className="text-emerald-600" />
                        รับชมแล้ว {currentWatchedPct}%
                      </>
                    )}
                  </span>
                )
              )}
            </div>

            {/* ชื่อคลิปและคำอธิบาย */}
            <div>
              <h2 className="text-xl font-bold text-gray-800 tracking-tight m-0">
                {cleanedLessonTitle}
              </h2>
              {cleanedLessonContent && (
                <p className="text-sm text-gray-500 leading-relaxed whitespace-pre-line mt-1.5 mb-0">
                  {cleanedLessonContent}
                </p>
              )}
            </div>

            {/* เอกสารแนบประกอบบทเรียน (กรณีบทเรียนวิดีโอมี attachmentUrl หรือ pdfUrl แนบเพิ่มเติม — โหมดอ่านอย่างเดียว) */}
            {!isCurrentPdf &&
              (currentLesson.attachmentUrl || currentLesson.pdfUrl) && (
                <>
                  <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200/80 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 border border-rose-200/80 flex items-center justify-center shrink-0">
                        <FileText size={18} />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-gray-900 block truncate">
                          {currentLesson.fileName || "เอกสารประกอบการเรียน (PDF)"}
                        </span>
                        <span className="text-[11px] text-gray-500">
                          เปิดอ่านเอกสารประกอบควบคู่กับวิดีโอ (อ่านอย่างเดียว)
                          {currentLesson.fileSize
                            ? ` · ${formatFileSize(currentLesson.fileSize)}`
                            : ""}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachmentReaderOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                    >
                      <BookOpen size={13} />
                      <span>เปิดอ่านเอกสาร</span>
                    </button>
                  </div>

                  <ProtectedPdfModal
                    isOpen={attachmentReaderOpen}
                    onClose={() => setAttachmentReaderOpen(false)}
                    pdfUrl={(currentLesson.attachmentUrl || currentLesson.pdfUrl) as string}
                    title={cleanedLessonTitle}
                    fileName={currentLesson.fileName}
                    fileSize={currentLesson.fileSize}
                  />
                </>
              )}

            {/* กล่องคำแนะนำ (Yellow Alert Box) */}
            <div className="bg-amber-50/50 border border-amber-200 p-3.5 rounded-xl flex items-start gap-3">
              <Lightbulb size={18} className="text-amber-500 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <span className="text-sm font-semibold text-gray-800 block mb-0.5">
                  แนวทางปฏิบัติเพื่อผลลัพธ์ที่ดีที่สุด
                </span>
                <p className="text-xs text-gray-600 mb-0">
                  ทำความเข้าใจสาระสำคัญ และนำไปประยุกต์ใช้ในการปฏิบัติงานจริงเพื่อเพิ่มประสิทธิภาพและความแม่นยำในการทำงาน
                </p>
              </div>
            </div>

            {/* แถบ Status ด้านล่างสุด (บันทึกเรียนจบอัตโนมัติสำหรับวิดีโอและ PDF โดยไม่ต้องกดปุ่ม) */}
            <div className="flex flex-wrap items-center justify-between p-3 bg-gray-50 rounded-xl mt-1 gap-3">
              <div className="flex items-center gap-2 text-xs text-gray-500">
                {isCurrentPdf && isCurrentPdfCompletedStrict ? (
                  <CheckCircle2
                    size={16}
                    className="text-emerald-600 shrink-0"
                  />
                ) : (
                  <ShieldCheck
                    size={16}
                    className="text-emerald-600 shrink-0"
                  />
                )}
                <span
                  className={
                    isCurrentPdf && isCurrentPdfCompletedStrict
                      ? "text-emerald-700 font-semibold"
                      : undefined
                  }
                >
                  {isCurrentPdf
                    ? isCurrentPdfCompletedStrict
                      ? "อ่านเอกสารครบทุกหน้าแล้ว สามารถไปบทเรียนถัดไปหรือทำแบบทดสอบได้"
                      : !pdfReadingState?.isDocumentOpened
                        ? "กรุณากด 'เปิดอ่านเอกสาร PDF' และอ่านให้ครบทุกหน้าเพื่อปลดล็อก"
                        : pdfReadingState.isCurrentPageCompleted
                          ? `อ่านหน้า ${pdfReadingState.currentPage} ครบแล้ว (${pdfReadingState.completedPagesCount}/${pdfReadingState.totalPages} หน้า) — กด 'หน้าถัดไป' เพื่ออ่านต่อ`
                          : !pdfReadingState.hasReachedPageBottom
                            ? "กรุณาเลื่อนอ่านหน้านี้ลงไปจนสุดเพื่อเริ่มนับเวลา"
                            : pdfReadingState.remainingSeconds > 0
                              ? `เลื่อนอ่านสุดหน้านี้แล้ว - กำลังนับเวลา (เหลืออีก ${pdfReadingState.remainingSeconds} วินาที)`
                              : "กำลังบันทึกความคืบหน้าการอ่านเอกสาร..."
                    : isCurrentGoogleDriveVideo
                      ? "รับชมวิดีโอจาก Google Drive ให้จบ แล้วกดปุ่ม \"ทำเครื่องหมายว่าเรียนจบบทนี้แล้ว\" เพื่อบันทึกความคืบหน้า"
                      : isCurrentVideo
                        ? "ระบบบันทึกความคืบหน้าและขึ้นเครื่องหมายเรียนจบให้อัตโนมัติทันทีเมื่อรับชมวิดีโอจบ"
                        : "ศึกษาเนื้อหาบทเรียนครบถ้วนแล้ว กดบันทึกเพื่อไปต่อ"}
                </span>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                {lesson > 0 && (
                  <button
                    type="button"
                    onClick={() => setLesson(lesson - 1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-medium text-gray-700 hover:bg-gray-100 transition-all cursor-pointer"
                  >
                    <ChevronLeft size={14} />
                    ก่อนหน้า
                  </button>
                )}

                {isCurrentPdf ? (
                  (() => {
                    const isPdfUnlocked = isCurrentPdfCompletedStrict;
                    const pdfLockedTooltip =
                      pdfReadingState && pdfReadingState.totalPages > 0
                        ? `กรุณาอ่านและนับเวลาให้ครบทุกหน้าก่อน (อ่านครบแล้ว ${pdfReadingState.completedPagesCount}/${pdfReadingState.totalPages} หน้า)`
                        : "กรุณาเลื่อนอ่านเอกสารและนับเวลาให้ครบทุกหน้าก่อน";
                    const isLastLessonWithQuiz =
                      lesson >= selected.lessons.length - 1 &&
                      courseQuizList.length > 0 &&
                      !isCoursePassed;

                    if (!isPdfUnlocked) {
                      return (
                        <button
                          type="button"
                          disabled
                          title={pdfLockedTooltip}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs bg-gray-200 text-gray-400 border border-gray-200 cursor-not-allowed"
                        >
                          <Lock size={13} className="shrink-0" />
                          <span>
                            {isLastLessonWithQuiz
                              ? "ถัดไป • ทำแบบทดสอบ"
                              : "ถัดไป"}
                          </span>
                          <ArrowRight size={14} className="shrink-0" />
                        </button>
                      );
                    }

                    if (lesson < selected.lessons.length - 1) {
                      return (
                        <button
                          type="button"
                          onClick={() => setLesson(lesson + 1)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs shadow-xs transition-all cursor-pointer bg-emerald-700 hover:bg-emerald-800 text-white"
                        >
                          <span>ถัดไป</span>
                          <ArrowRight size={14} />
                        </button>
                      );
                    }

                    if (isLastLessonWithQuiz && !isAllLessonsCompleted) {
                      return (
                        <button
                          type="button"
                          disabled
                          title={`กรุณาเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบได้ (เรียนแล้ว ${completedLessonsInCourseCount}/${selected.lessons.length} บท)`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs bg-gray-200 text-gray-400 border border-gray-200 cursor-not-allowed"
                        >
                          <Lock size={13} className="shrink-0" />
                          <span>ถัดไป • ทำแบบทดสอบ</span>
                          <ArrowRight size={14} className="shrink-0" />
                        </button>
                      );
                    }

                    if (
                      isAllLessonsCompleted &&
                      courseQuizList.length > 0 &&
                      !isCoursePassed
                    ) {
                      return (
                        <button
                          type="button"
                          onClick={openQuizIfEligible}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs shadow-xs transition-all cursor-pointer bg-emerald-700 hover:bg-emerald-800 text-white"
                        >
                          <Sparkles size={14} />
                          <span>ทำแบบทดสอบหลังเรียน ({courseQuizList.length} ข้อ)</span>
                        </button>
                      );
                    }

                    return (
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs bg-emerald-100 text-emerald-800 border border-emerald-200">
                        <CheckCircle2 size={14} className="text-emerald-700" />
                        <span>อ่านจบแล้ว ✓ (100%)</span>
                      </span>
                    );
                  })()
                ) : isCurrentVideo ? (
                  isCurrentCompleted ? (
                    lesson < selected.lessons.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => setLesson(lesson + 1)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs shadow-xs transition-all cursor-pointer bg-emerald-700 hover:bg-emerald-800 text-white"
                      >
                        <span>ไปบทถัดไป</span>
                        <ArrowRight size={14} />
                      </button>
                    ) : isAllLessonsCompleted &&
                      courseQuizList.length > 0 &&
                      !isCoursePassed ? (
                      <button
                        type="button"
                        onClick={openQuizIfEligible}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs shadow-xs transition-all cursor-pointer bg-emerald-700 hover:bg-emerald-800 text-white"
                      >
                        <Sparkles size={14} />
                        <span>ทำแบบทดสอบหลังเรียน ({courseQuizList.length} ข้อ)</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs bg-emerald-100 text-emerald-800 border border-emerald-200">
                        <CheckCircle2 size={14} className="text-emerald-700" />
                        <span>เรียนจบแล้ว ✓ (100%)</span>
                      </span>
                    )
                  ) : isCurrentGoogleDriveVideo ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={complete}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs shadow-xs transition-all cursor-pointer bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50"
                    >
                      <CheckCircle2 size={14} />
                      <span>
                        {busy
                          ? "กำลังบันทึก…"
                          : "ทำเครื่องหมายว่าเรียนจบบทนี้แล้ว"}
                      </span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-gray-500 border border-gray-200 tabular-nums">
                      <Clock size={13} className="text-emerald-600" />
                      <span>
                        รับชมแล้ว {currentWatchedPct}% · บันทึกอัตโนมัติเมื่อดูจบ
                      </span>
                    </span>
                  )
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    className={
                      "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs shadow-xs transition-all cursor-pointer " +
                      (isCurrentCompleted
                        ? "bg-slate-900 hover:bg-slate-800 text-white"
                        : "bg-[#005B36] hover:bg-[#00462A] text-white")
                    }
                    onClick={complete}
                  >
                    {isCurrentCompleted ? (
                      lesson < selected.lessons.length - 1 ? (
                        <>
                          <span>ไปบทถัดไป</span>
                          <ArrowRight size={14} />
                        </>
                      ) : (
                        <>
                          <Check size={14} />
                          <span>เรียนจบคอร์สนี้แล้ว</span>
                        </>
                      )
                    ) : (
                      <>
                        <Check size={14} />
                        <span>ทำเครื่องหมายว่าเรียนจบ</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* แท็บที่ 2: แบบทดสอบ (Quiz / Final Knowledge Check) */}
        {activeTab === "quiz" && (
          <section className="classroom-quiz-card bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-gray-100 mt-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold text-amber-500 uppercase tracking-widest flex items-center gap-1">
                  <Sparkles size={11} className="text-amber-500" /> FINAL KNOWLEDGE CHECK
                </span>
                {courseQuizList.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200/80 px-2.5 py-0.5 text-[11px] font-semibold">
                    เกณฑ์ผ่าน {resolveCoursePassingScore(selected)}%
                  </span>
                )}
              </div>
              {isCoursePassed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold">
                  <CheckCircle2 size={12} /> ผ่านการประเมินแล้ว
                </span>
              )}
            </div>

            <h2 className="text-lg font-bold text-gray-800 m-0">
              แบบทดสอบประเมินผลการเรียนรู้
            </h2>

            {!isAllLessonsCompleted || isQuizLocked ? (
              <div className="flex flex-col gap-3 p-4 bg-slate-50 border border-slate-100 rounded-xl">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-200/80 text-slate-500 flex items-center justify-center shrink-0">
                      <Lock size={15} />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-gray-800 m-0">
                        แบบทดสอบถูกล็อกอยู่
                      </h3>
                      <p className="text-xs text-gray-500 m-0">
                        กรุณาเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบได้ (เรียนแล้ว {completedLessonsInCourseCount}/{selected.lessons.length} บทเรียน)
                      </p>
                    </div>
                  </div>

                  <span className="px-3 py-1 bg-white border border-gray-200 rounded-full text-xs font-medium text-gray-600 shrink-0">
                    เหลืออีก {remainingLessons} บทเรียน
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-200/60">
                  <div className="flex items-center justify-between text-xs text-gray-500 mb-1">
                    <span>ความคืบหน้าสู่แบบทดสอบ</span>
                    <span className="font-semibold text-emerald-600">
                      {courseProgress}%
                    </span>
                  </div>
                  <div className="h-1.5 bg-gray-200 rounded-full w-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                      style={{ width: `${courseProgress}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-1 space-y-4">
                <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200/70 text-xs font-medium text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                    <span>
                      {isCoursePassed
                        ? `คุณผ่านแบบทดสอบแล้ว${typeof courseProgressObj?.quizScore === "number" && typeof courseProgressObj?.quizTotal === "number" && courseProgressObj.quizTotal > 0 ? ` (${courseProgressObj.quizScore}/${courseProgressObj.quizTotal} คะแนน)` : ""} สามารถรับใบประกาศนียบัตรได้ทันที`
                        : `เรียนครบทุกบทแล้ว · แบบทดสอบทั้งหมด ${courseQuizList.length} ข้อ · เกณฑ์ผ่าน ${resolveCoursePassingScore(selected)}% (ตอบแล้ว ${quizAnsweredCount}/${courseQuizList.length} ข้อ)`}
                    </span>
                  </div>
                  {courseQuizList.length > 0 && !isCoursePassed && (
                    <button
                      type="button"
                      onClick={openQuizIfEligible}
                      className="px-3 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      เปิดหน้าต่างสอบเต็มจอ
                    </button>
                  )}
                </div>

                {/* แถบความคืบหน้าการตอบข้อสอบ */}
                {courseQuizList.length > 1 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-gray-500">
                      <span>ความคืบหน้าการทำแบบทดสอบ</span>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        ตอบแล้ว {quizAnsweredCount} / {courseQuizList.length} ข้อ
                      </span>
                    </div>
                    <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.round((quizAnsweredCount / courseQuizList.length) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* แสดงคำถามทั้งหมดแบบ Dynamic ซิงก์กับ AutoQuizModal */}
                <div className="space-y-4">
                  {courseQuizList.map((qItem, qIdx) => {
                    const selectedOpt = quizAnswers[qIdx];
                    return (
                      <div
                        key={qIdx}
                        className="p-4 rounded-xl bg-slate-50/60 border border-slate-200/70 space-y-2.5"
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="w-6 h-6 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {qIdx + 1}
                          </span>
                          <h3 className="text-sm sm:text-base font-bold text-slate-800 m-0 leading-snug">
                            {qItem.question}
                          </h3>
                        </div>
                        <div className="space-y-2">
                          {qItem.options.map((o, i) => {
                            const isSelected = selectedOpt === i;
                            return (
                              <label
                                className={
                                  "quiz-option flex items-center gap-3 p-3 rounded-xl border text-xs sm:text-sm font-medium transition-all cursor-pointer " +
                                  (isSelected
                                    ? "bg-emerald-50/80 border-emerald-500 text-emerald-950 font-semibold shadow-2xs"
                                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300")
                                }
                                key={i}
                              >
                                <input
                                  type="radio"
                                  name={`tab-quiz-answer-${qIdx}`}
                                  className="sr-only"
                                  checked={isSelected}
                                  onChange={() => handleSelectQuizAnswer(qIdx, i)}
                                />
                                <span
                                  className={
                                    "w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 transition-colors " +
                                    (isSelected
                                      ? "bg-emerald-600 text-white shadow-2xs"
                                      : "bg-slate-100 text-slate-500")
                                  }
                                >
                                  {OPTION_LETTERS[i] ?? i + 1}
                                </span>
                                <span className="flex-1">{o}</span>
                                {isSelected && (
                                  <CheckCircle2
                                    size={17}
                                    className="text-emerald-600 shrink-0"
                                  />
                                )}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    className={`primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-all ${
                      allQuizAnswered && !busy
                        ? "text-white bg-[#005B36] hover:bg-[#00462A] cursor-pointer"
                        : "bg-gray-200 text-gray-500 cursor-not-allowed shadow-none"
                    }`}
                    onClick={() => void handleSubmitAllQuiz()}
                    disabled={!allQuizAnswered || busy}
                  >
                    <span>
                      {busy
                        ? "กำลังตรวจคำตอบ..."
                        : allQuizAnswered
                          ? "ส่งคำตอบเพื่อจบหลักสูตร"
                          : `กรุณาตอบให้ครบ (${quizAnsweredCount}/${courseQuizList.length})`}
                    </span>
                    {!busy && <ArrowRight size={15} />}
                  </button>

                  {quizSubmitResult && !quizSubmitResult.passed && (
                    <button
                      type="button"
                      onClick={handleRetryQuiz}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 ring-1 ring-inset ring-gray-200 text-xs font-semibold cursor-pointer"
                    >
                      <RotateCcw size={14} />
                      <span>ล้างคำตอบเพื่อทำใหม่</span>
                    </button>
                  )}

                  {isCoursePassed && (
                    <button
                      type="button"
                      onClick={handleGoToCertificate}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold cursor-pointer"
                    >
                      <GraduationCap size={15} />
                      <span>ดูใบประกาศนียบัตร</span>
                    </button>
                  )}
                </div>

                {(quizSubmitResult || quizResult) && (
                  <div
                    role="status"
                    className={`p-3.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-between gap-2 ${
                      quizSubmitResult
                        ? quizSubmitResult.passed
                          ? "bg-emerald-100/70 border-emerald-300 text-emerald-900"
                          : "bg-amber-50 border-amber-300 text-amber-900"
                        : isCoursePassed
                          ? "bg-emerald-100/70 border-emerald-300 text-emerald-900"
                          : "bg-amber-50 border-amber-300 text-amber-900"
                    }`}
                  >
                    <span>
                      {quizSubmitResult
                        ? quizSubmitResult.passed
                          ? `ผ่านแบบทดสอบแล้ว! ได้ ${quizSubmitResult.score} / ${quizSubmitResult.total} คะแนน (${quizSubmitResult.percent}% · เกณฑ์ผ่าน ${quizSubmitResult.passingScore ?? quizSubmitResult.passThreshold ?? resolveCoursePassingScore(selected)}%)`
                          : `ยังไม่ผ่านเกณฑ์ ได้ ${quizSubmitResult.score} / ${quizSubmitResult.total} คะแนน (${quizSubmitResult.percent}%) — ต้องการอย่างน้อย ${quizSubmitResult.passingScore ?? quizSubmitResult.passThreshold ?? resolveCoursePassingScore(selected)}%`
                        : quizResult}
                    </span>
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>

      {/* หน้าต่างแบบทดสอบหลังเรียนอัตโนมัติ (Hard-Lock: เปิดได้เฉพาะเมื่อเรียนครบทุกบทเรียนจริงเท่านั้น) */}
      <AutoQuizModal
        isOpen={showAutoQuizModal && isAllLessonsCompleted && !isQuizLocked}
        onClose={() => setShowAutoQuizModal(false)}
        courseTitle={selected.title}
        passingScore={resolveCoursePassingScore(selected)}
        questions={courseQuizList}
        answers={quizAnswers}
        onSelectAnswer={handleSelectQuizAnswer}
        busy={busy}
        result={quizSubmitResult}
        onSubmit={handleSubmitAllQuiz}
        onRetry={handleRetryQuiz}
        onGoToCertificate={handleGoToCertificate}
      />
    </div>
  );
}
