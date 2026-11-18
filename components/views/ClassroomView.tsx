"use client";
import { useState, useEffect, useCallback } from "react";
import {
  ChevronLeft,
  Check,
  CheckCircle2,
  Play,
  ArrowRight,
  Clock,
  User,
  Sparkles,
  Award,
  Lock,
  BookOpen,
  Lightbulb,
  ShieldCheck,
  PenLine,
  Copy,
  Target,
  GraduationCap,
  Building2,
} from "lucide-react";
import {
  COMPANIES_INFO,
  type Company,
  type PublicCourse,
  type PublicUser,
  type Progress,
  type VideoProgress,
} from "../../lib/types";
import { useCompany } from "../../lib/company-context";
import {
  formatLessonContent,
  formatLessonTitle,
} from "../../lib/lesson-format";
import VideoPlayer from "../../app/video-player";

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
  percent: (c: PublicCourse) => number;
  complete: () => void | Promise<void>;
  submitQuiz: () => void | Promise<void>;
  notify: (e: unknown) => void;
}

type ClassroomTab = "details" | "content" | "quiz" | "notes" | "cert";

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

export default function ClassroomView({
  user,
  selected,
  setSelected,
  lesson,
  setLesson,
  busy,
  answer,
  setAnswer,
  quizResult,
  pFor,
  videoFor,
  updateVideoProgress,
  percent,
  complete,
  submitQuiz,
  notify,
}: ClassroomViewProps) {
  const { activeCompany, companyInfo } = useCompany();
  const courseCompany = (selected.company || activeCompany || "AGE") as Company;
  const courseCompanyInfo = COMPANIES_INFO[courseCompany] || companyInfo;

  // State สำหรับระบบ Tabs ด้านล่าง Video Player
  const [activeTab, setActiveTab] = useState<ClassroomTab>("details");
  const [studyNote, setStudyNote] = useState("");
  const [noteStatus, setNoteStatus] = useState<"idle" | "saved">("idle");
  const [copiedNote, setCopiedNote] = useState(false);

  const currentLesson = selected.lessons[lesson] ?? selected.lessons[0];
  const courseProgressObj = pFor(selected.id);
  const courseProgress = percent(selected);
  const completedIds = courseProgressObj?.completed ?? [];
  const isCoursePassed = Boolean(courseProgressObj?.passed);
  const isCurrentCompleted = completedIds.includes(currentLesson.id);
  const currentVideoProgress = videoFor(selected.id, currentLesson.id);
  const currentLessonDurationSec =
    currentLesson.videoDurationSeconds ?? currentLesson.minutes * 60;
  const currentWatchedPct = currentLesson.videoUrl
    ? Math.min(
        100,
        Math.floor(
          ((currentVideoProgress?.maxWatchedTime ?? 0) /
            Math.max(1, currentLessonDurationSec)) *
            100,
        ),
      )
    : isCurrentCompleted
      ? 100
      : 0;
  const cleanedLessonTitle = formatLessonTitle(currentLesson.title, lesson);
  const cleanedLessonContent = formatLessonContent(currentLesson.content);
  const remainingLessons = Math.max(
    0,
    selected.lessons.length - completedIds.length,
  );
  const isVideoFinished =
    !currentLesson.videoUrl ||
    Boolean(currentVideoProgress?.completed) ||
    isCurrentCompleted;

  const noteStorageKey = `aag_study_note_${selected.id}_${currentLesson.id}`;

  // Load saved study note for the active lesson from localStorage
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(noteStorageKey) || "";
      setStudyNote(saved);
      setNoteStatus(saved ? "saved" : "idle");
    } catch {
      setStudyNote("");
    }
  }, [noteStorageKey]);

  const handleNoteChange = useCallback(
    (value: string) => {
      setStudyNote(value);
      try {
        window.localStorage.setItem(noteStorageKey, value);
        setNoteStatus("saved");
      } catch {
        // Ignore storage quota errors cleanly
      }
    },
    [noteStorageKey],
  );

  const appendQuickTag = (tag: string) => {
    const prefix = studyNote.trim() ? `${studyNote.trimEnd()}\n` : "";
    handleNoteChange(`${prefix}${tag} `);
  };

  const handleCopyNote = async () => {
    if (!studyNote.trim()) return;
    try {
      await navigator.clipboard.writeText(studyNote);
      setCopiedNote(true);
      setTimeout(() => setCopiedNote(false), 2000);
    } catch {
      notify("ไม่สามารถคัดลอกข้อความได้");
    }
  };

  // Radial progress gauge geometry
  const dialRadius = 18;
  const dialCircumference = 2 * Math.PI * dialRadius;
  const dialOffset =
    dialCircumference - (dialCircumference * Math.min(100, courseProgress)) / 100;

  // Instructor initials
  const instructorInitials = (selected.instructor || "A")
    .trim()
    .slice(0, 2)
    .toUpperCase();

  const TABS: { id: ClassroomTab; label: string }[] = [
    { id: "details", label: "รายละเอียด" },
    { id: "content", label: "เนื้อหา" },
    { id: "quiz", label: "แบบทดสอบ" },
    { id: "notes", label: "บันทึกย่อ" },
    { id: "cert", label: "ใบประกาศ" },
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

      {/* กล่องวิดีโอด้านบนสุด กดดูได้ทันที */}
      {Boolean(currentLesson.videoUrl?.trim()) && (
        <div className="classroom-video-box rounded-2xl overflow-hidden shadow-lg bg-black border border-slate-900/60">
          <VideoPlayer
            key={currentLesson.id}
            courseId={selected.id}
            lessonId={currentLesson.id}
            src={currentLesson.videoUrl?.trim() || ""}
            durationSeconds={currentLessonDurationSec}
            initialProgress={currentVideoProgress}
            onProgress={updateVideoProgress}
            onError={(err) => console.warn("Video progress sync warning:", err)}
          />
        </div>
      )}

      {/* =================================================================
          2. ส่วนล่าง (Content Area) - แถบเมนู Tabs แนวนอน (Scrollable X)
         ================================================================= */}
      <div className="mt-4">
        <div
          role="tablist"
          aria-label="แท็บข้อมูลการเรียน"
          className="flex gap-2 overflow-x-auto whitespace-nowrap p-2 bg-gray-50 border border-gray-200/80 border-b rounded-t-2xl"
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={
                  isActive
                    ? "bg-green-600 text-white px-4 py-2 rounded-full text-sm font-medium shadow-xs transition-all cursor-pointer shrink-0"
                    : "text-gray-600 px-4 py-2 rounded-full text-sm font-medium hover:bg-gray-200 transition-all cursor-pointer shrink-0"
                }
              >
                {tab.label}
                {tab.id === "content" && (
                  <span
                    className={
                      "ml-1.5 text-xs px-1.5 py-0.5 rounded-full " +
                      (isActive
                        ? "bg-white/20 text-white"
                        : "bg-gray-200/80 text-gray-700")
                    }
                  >
                    {completedIds.length}/{selected.lessons.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* =================================================================
            3. การแสดงผลเนื้อหาตามแท็บที่เลือก (Conditional Rendering)
           ================================================================= */}

        {/* แท็บที่ 1: รายละเอียด (Lesson Details Card) */}
        {activeTab === "details" && (
          <section className="classroom-lesson-card bg-white p-4 sm:p-5 rounded-b-2xl shadow-sm border border-t-0 border-gray-100 flex flex-col gap-3.5">
            {/* กลุ่ม Tags ด้านบน */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 bg-gray-50 text-gray-600 rounded-full text-xs font-medium">
                บทที่ {lesson + 1} จาก {selected.lessons.length}
              </span>
              <span className="px-2.5 py-1 bg-gray-50 text-gray-600 rounded-full text-xs font-medium inline-flex items-center gap-1">
                <Clock size={12} className="text-gray-400" />
                {currentLesson.minutes} นาที
              </span>

              {currentLesson.videoUrl && (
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
                  ) : (
                    <>
                      <Play size={11} className="text-emerald-600" />
                      รับชมแล้ว {currentWatchedPct}%
                    </>
                  )}
                </span>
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

            {/* แถบ Status ด้านล่างสุด */}
            <div className="flex flex-wrap items-center justify-between p-3 bg-gray-50 rounded-xl mt-1 gap-3">
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
                <span>
                  {currentLesson.videoUrl
                    ? "ระบบบันทึกความคืบหน้าแบบเรียลไทม์ · สลับหน้าต่างหรือกลับมาดูต่อได้ตลอดเวลา"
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

                <button
                  type="button"
                  disabled={
                    busy ||
                    (!!currentLesson.videoUrl && !currentVideoProgress?.completed)
                  }
                  className={
                    "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs shadow-xs transition-all cursor-pointer " +
                    (isCurrentCompleted
                      ? "bg-slate-900 hover:bg-slate-800 text-white"
                      : currentLesson.videoUrl && !currentVideoProgress?.completed
                        ? "bg-gray-200 text-gray-400 cursor-not-allowed shadow-none"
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
                  ) : currentLesson.videoUrl && !currentVideoProgress?.completed ? (
                    <span className="text-xs text-gray-400 flex items-center gap-1">
                      <Lock size={13} />
                      <span>กรุณารับชมวิดีโอให้จบก่อน ({currentWatchedPct}%)</span>
                    </span>
                  ) : (
                    <>
                      <Check size={14} />
                      <span>ทำเครื่องหมายว่าเรียนจบ</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* แท็บที่ 2: เนื้อหาในหลักสูตร (Course Content / Playlist Card) */}
        {activeTab === "content" && (
          <section className="bg-white rounded-b-2xl shadow-sm border border-t-0 border-gray-100 overflow-hidden flex flex-col">
            <div className="bg-gradient-to-br from-emerald-50 via-teal-50/70 to-emerald-50 border-b border-emerald-100 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen size={16} className="text-emerald-700" />
                  <h3 className="text-sm sm:text-base font-bold text-emerald-950 m-0">
                    เนื้อหาในหลักสูตร
                  </h3>
                </div>
                <span className="text-xs font-bold text-emerald-800 bg-white/90 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  สำเร็จ {completedIds.length}/{selected.lessons.length} บท
                </span>
              </div>

              <div className="mt-3">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-emerald-900/80 font-medium">
                    ความคืบหน้าคอร์ส
                  </span>
                  <strong className="text-xs font-black text-emerald-800">
                    {courseProgress}%
                  </strong>
                </div>
                <div
                  className="w-full h-1.5 rounded-full bg-emerald-200/70 overflow-hidden"
                  role="progressbar"
                  aria-valuenow={courseProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 transition-all duration-500"
                    style={{ width: `${courseProgress}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {selected.lessons.map((l, i) => {
                const isActive = lesson === i;
                const isDone = completedIds.includes(l.id);
                const lessonDur = l.videoDurationSeconds ?? l.minutes * 60;
                const watchedPct = l.videoUrl
                  ? Math.min(
                      100,
                      Math.floor(
                        ((videoFor(selected.id, l.id)?.maxWatchedTime ?? 0) /
                          Math.max(1, lessonDur)) *
                          100,
                      ),
                    )
                  : isDone
                    ? 100
                    : 0;
                const itemTitle = formatLessonTitle(l.title, i);

                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setLesson(i)}
                    className={
                      "w-full text-left p-3.5 transition-all cursor-pointer flex items-start gap-3 " +
                      (isActive
                        ? "bg-emerald-50/75 border-l-4 border-l-emerald-600"
                        : "hover:bg-slate-50/80 border-l-4 border-l-transparent")
                    }
                  >
                    <span
                      className={
                        "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-all " +
                        (isDone
                          ? "bg-emerald-100 text-emerald-700"
                          : isActive
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "bg-slate-100 text-slate-500")
                      }
                    >
                      {isDone ? (
                        <CheckCircle2 size={15} />
                      ) : isActive ? (
                        <Play size={12} className="ml-0.5 fill-current" />
                      ) : (
                        i + 1
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div
                        className={
                          "text-sm leading-snug break-words " +
                          (isActive
                            ? "font-extrabold text-emerald-950"
                            : "font-semibold text-slate-800")
                        }
                      >
                        {itemTitle}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock size={11} />
                          {l.minutes} นาที
                        </span>
                        {l.videoUrl && (
                          <>
                            <span>·</span>
                            <span
                              className={
                                isDone
                                  ? "text-emerald-600 font-semibold"
                                  : "text-slate-500"
                              }
                            >
                              {isDone ? "เรียนจบแล้ว" : `รับชม ${watchedPct}%`}
                            </span>
                          </>
                        )}
                      </div>
                      {l.videoUrl && !isDone && watchedPct > 0 && (
                        <div className="mt-1.5 h-1 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                            style={{ width: `${watchedPct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* แท็บที่ 3: แบบทดสอบ (Quiz / Final Knowledge Check) */}
        {activeTab === "quiz" && (
          <section className="classroom-quiz-card bg-white p-4 sm:p-5 rounded-b-2xl shadow-sm border border-t-0 border-gray-100 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-amber-500 uppercase tracking-widest flex items-center gap-1">
                <Sparkles size={11} className="text-amber-500" /> FINAL KNOWLEDGE CHECK
              </span>
              {isCoursePassed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold">
                  <CheckCircle2 size={12} /> ผ่านการประเมินแล้ว
                </span>
              )}
            </div>

            <h2 className="text-lg font-bold text-gray-800 m-0">
              แบบทดสอบประเมินผลการเรียนรู้
            </h2>

            {courseProgress < 100 ? (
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
                        เรียนครบทุกบท ({completedIds.length}/{selected.lessons.length} บทเรียน) เพื่อปลดล็อก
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
              <div className="mt-1">
                <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200/70 text-xs font-medium text-emerald-900 mb-3 flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                  <span>
                    ยินดีด้วย! คุณเรียนจบครบทุกบทแล้ว กรุณาตอบคำถามด้านล่างเพื่อผ่านการอบรมและรับใบประกาศนียบัตร
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-800 mt-2 mb-3">
                  {selected.quiz.question}
                </h3>
                <div className="space-y-2">
                  {selected.quiz.options.map((o, i) => {
                    const isSelected = answer === i;
                    return (
                      <label
                        className={
                          "quiz-option flex items-center gap-3 p-3.5 rounded-xl border text-sm font-medium transition-all cursor-pointer " +
                          (isSelected
                            ? "bg-emerald-50/80 border-emerald-500 text-emerald-950 font-semibold shadow-2xs"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300")
                        }
                        key={i}
                      >
                        <input
                          type="radio"
                          name="answer"
                          className="sr-only"
                          checked={isSelected}
                          onChange={() => setAnswer(i)}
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
                <button
                  type="button"
                  className="primary inline-flex items-center gap-2 mt-4 px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-white bg-[#005B36] hover:bg-[#00462A] shadow-sm transition-all cursor-pointer"
                  onClick={submitQuiz}
                  disabled={answer === null || busy}
                >
                  <span>ส่งคำตอบเพื่อจบหลักสูตร</span>
                  <ArrowRight size={15} />
                </button>
                {quizResult && (
                  <div
                    role="status"
                    className="mt-3 p-3.5 rounded-xl bg-emerald-100/70 border border-emerald-300 text-xs sm:text-sm font-bold text-emerald-900"
                  >
                    {quizResult}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* แท็บที่ 4: บันทึกย่อ (Study Notes Card) */}
        {activeTab === "notes" && (
          <section className="bg-white rounded-b-2xl shadow-sm border border-t-0 border-gray-100 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200/70 text-amber-600 flex items-center justify-center shrink-0">
                  <PenLine size={15} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 m-0">
                    บันทึกช่วยจำขณะเรียน
                  </h4>
                  <span className="text-[11px] text-slate-400 block">
                    บทที่ {lesson + 1} · เก็บเป็นโน้ตส่วนตัวในเครื่องของคุณ
                  </span>
                </div>
              </div>

              {noteStatus === "saved" && studyNote.trim() && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full">
                  <Check size={10} /> บันทึกแล้ว
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {["#ประเด็นสำคัญ:", "#นำไปใช้:", "#ทบทวน:"].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => appendQuickTag(tag)}
                  className="text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-200 border border-slate-200/70 rounded-lg px-2.5 py-1 transition-colors cursor-pointer"
                >
                  + {tag.replace(":", "")}
                </button>
              ))}
            </div>

            <textarea
              value={studyNote}
              onChange={(e) => handleNoteChange(e.target.value)}
              placeholder="จดสรุปใจความสำคัญหรือสิ่งที่ได้เรียนรู้จากบทเรียนนี้..."
              rows={5}
              aria-label="สมุดโน้ตบันทึกการเรียน"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none transition-all resize-y"
            />

            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>{studyNote.length} ตัวอักษร</span>
              {studyNote.trim() && (
                <button
                  type="button"
                  onClick={handleCopyNote}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                >
                  {copiedNote ? <Check size={12} /> : <Copy size={12} />}
                  {copiedNote ? "คัดลอกแล้ว" : "คัดลอกโน้ต"}
                </button>
              )}
            </div>
          </section>
        )}

        {/* แท็บที่ 5: ใบประกาศนียบัตร & ขั้นตอนความสำเร็จ (Certificate Card) */}
        {activeTab === "cert" && (
          <section className="bg-white rounded-b-2xl shadow-sm border border-t-0 border-gray-100 p-4 sm:p-5 space-y-4">
            {/* ส่วนที่ 1: เช็กลิสต์ความก้าวหน้า */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
                  <Target size={16} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 m-0">
                    ขั้นตอนรับใบประกาศนียบัตร
                  </h4>
                  <span className="text-[11px] text-slate-400 block">
                    เช็กลิสต์ความก้าวหน้าของคุณ
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* Step 1 */}
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50/90 border border-slate-100">
                  <span
                    className={
                      "w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 " +
                      (isVideoFinished
                        ? "bg-emerald-600 text-white"
                        : "bg-emerald-100 text-emerald-700")
                    }
                  >
                    {isVideoFinished ? <Check size={13} /> : "1"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-800 m-0">
                      รับชมเนื้อหาบทเรียน
                    </p>
                    <span className="text-[11px] text-slate-500">
                      {isVideoFinished
                        ? "รับชมครบถ้วนแล้ว 100%"
                        : `รับชมแล้ว ${currentWatchedPct}%`}
                    </span>
                  </div>
                </div>

                {/* Step 2 */}
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50/90 border border-slate-100">
                  <span
                    className={
                      "w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 " +
                      (courseProgress === 100
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-200 text-slate-600")
                    }
                  >
                    {courseProgress === 100 ? <Check size={13} /> : "2"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-800 m-0">
                      เรียนครบทุกบทในหลักสูตร
                    </p>
                    <span className="text-[11px] text-slate-500">
                      {completedIds.length} จาก {selected.lessons.length} บทเรียน
                    </span>
                  </div>
                </div>

                {/* Step 3 */}
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50/90 border border-slate-100">
                  <span
                    className={
                      "w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 " +
                      (isCoursePassed
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-200 text-slate-600")
                    }
                  >
                    {isCoursePassed ? <Check size={13} /> : "3"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-800 m-0">
                      ผ่านแบบทดสอบประเมินผล
                    </p>
                    <span className="text-[11px] text-slate-500">
                      {isCoursePassed
                        ? "รับใบประกาศนียบัตรแล้ว"
                        : courseProgress === 100
                          ? "พร้อมทำแบบทดสอบ"
                          : "ปลดล็อกเมื่อเรียนครบทุกบท"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* ส่วนที่ 2: พรีวิวใบประกาศนียบัตร */}
            <div className="classroom-cert-teaser rounded-2xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 text-white p-4 sm:p-5 shadow-md relative overflow-hidden">
              <div className="relative z-10">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-amber-400/20 border border-amber-300/40 text-amber-300 flex items-center justify-center">
                      <GraduationCap size={17} />
                    </div>
                    <h4 className="text-sm font-bold text-white m-0">
                      ใบประกาศนียบัตรรับรองผล
                    </h4>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/10 text-emerald-200 border border-white/15">
                    {courseCompanyInfo.badge}
                  </span>
                </div>

                {/* Miniature Visual Certificate Card */}
                <div className="rounded-xl bg-gradient-to-br from-white via-slate-50 to-emerald-50/70 text-slate-900 p-3.5 border border-amber-300/60 shadow-inner mb-3 relative">
                  <div className="border border-dashed border-emerald-700/25 rounded-lg p-2.5 text-center">
                    <div className="inline-flex items-center gap-1 text-[9px] font-bold tracking-widest uppercase text-emerald-800 mb-1">
                      <Award size={11} className="text-amber-500" />
                      CERTIFICATE OF COMPLETION
                    </div>
                    <p className="text-xs font-extrabold text-slate-900 truncate m-0">
                      {user?.name || "ผู้เข้าอบรม"}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5 mb-1.5">
                      ผ่านหลักสูตร: {selected.title}
                    </p>
                    <span className="inline-block text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      {courseCompanyInfo.shortName} Academy
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs font-semibold text-emerald-100 bg-white/10 px-3 py-2 rounded-xl border border-white/10">
                  <span>สถานะใบประกาศฯ</span>
                  <span className="text-amber-300 font-bold">
                    {isCoursePassed
                      ? "ปลดล็อกเรียบร้อย"
                      : courseProgress === 100
                        ? "พร้อมสอบรับใบประกาศ"
                        : `เหลืออีก ${remainingLessons} บท`}
                  </span>
                </div>

                <div className="mt-3 pt-3 border-t border-white/10 flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-100 text-xs font-bold flex items-center justify-center shrink-0">
                    {instructorInitials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10px] text-emerald-200/70">
                      ผู้จัดทำและวิทยากร
                    </span>
                    <span className="block text-xs font-semibold text-white truncate">
                      {selected.instructor}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
