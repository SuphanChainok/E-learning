"use client";

import { useState } from "react";
import Image from "next/image";
import {
  BookOpen,
  ArrowUpRight,
  Clock,
  Play,
  RotateCw,
  X,
  FileText,
} from "lucide-react";
import type { PublicCourse, Course, Company } from "../lib/types";

const DEFAULT_LESSON_COVERS = [
  "/images/courses/age-real-1.jpg",
  "/images/courses/age-real-2.jpg",
  "/images/courses/age-real-3.jpg",
  "/images/courses/age-real-4.jpg",
  "/images/courses/age-real-5.jpg",
];

export function isVideoMedia(url?: string): boolean {
  if (!url) return false;
  const clean = url.split("?")[0].toLowerCase();
  return (
    clean.endsWith(".mp4") ||
    clean.endsWith(".webm") ||
    clean.endsWith(".mov") ||
    clean.endsWith(".ogg") ||
    clean.startsWith("data:video")
  );
}

export function getCourseCoverImage(
  course: Pick<PublicCourse | Course, "category" | "color"> & {
    thumbnail?: string;
    company?: Company;
  },
): string {
  // 1. ตรวจสอบรูปภาพหน้าปกที่กำหนดมาจากฐานข้อมูล / ข้อมูลหลักสูตร
  if (course.thumbnail && course.thumbnail.trim()) {
    return course.thumbnail.trim();
  }

  // 2. หากยังไม่มีรูปภาพ (Fallback) ให้แสดงรูปภาพ Default ตามบริษัทนั้นๆ
  const comp = course.company || "AGE";
  if (comp === "ABM") {
    return "/images/courses/fallback-abm.jpg";
  }
  if (comp === "AAG+") {
    return "/images/courses/fallback-aag.jpg";
  }
  return "/images/courses/fallback-age.jpg";
}

export interface CourseCardProps {
  course: PublicCourse;
  percent: (c: PublicCourse) => number;
  openCourse: (c: PublicCourse, lessonIndex?: number) => void;
  priority?: boolean;
  // Props สำหรับ Controlled Flip จาก Parent Component
  isFlipped?: boolean;
  onFlip?: () => void;
}

export default function CourseCard({
  course: c,
  percent,
  openCourse,
  priority = false,
  isFlipped: controlledFlipped,
  onFlip,
}: CourseCardProps) {
  // รองรับทั้งแบบ Controlled (จาก Parent) และ Uncontrolled Fallback
  const [internalFlipped, setInternalFlipped] = useState(false);
  const isFlipped =
    controlledFlipped !== undefined ? controlledFlipped : internalFlipped;
  const handleFlip = () => {
    if (onFlip) {
      onFlip();
    } else {
      setInternalFlipped((prev) => !prev);
    }
  };

  const pct = percent(c);
  const coverSrc = getCourseCoverImage(c);

  // ข้อมูลวิดีโอบทเรียน (Playlist) พร้อมรูป Thumbnail ที่แยกแตกต่างกันในแต่ละบทเรียน
  const lessonList =
    c.lessons && c.lessons.length > 0
      ? c.lessons.map((lesson, idx) => ({
          ...lesson,
          thumbnail:
            lesson.thumbnail ||
            DEFAULT_LESSON_COVERS[idx % DEFAULT_LESSON_COVERS.length],
        }))
      : [
          {
            id: "mock-1",
            title: "บทที่ 1: แนะนำเนื้อหาและภาพรวมหลักสูตร",
            minutes: 5,
            thumbnail: "/images/courses/age-real-1.jpg",
          },
          {
            id: "mock-2",
            title: "บทที่ 2: ความรู้พื้นฐานและข้อกำหนดความปลอดภัย",
            minutes: 12,
            thumbnail: "/images/courses/age-real-2.jpg",
          },
          {
            id: "mock-3",
            title: "บทที่ 3: ขั้นตอนการดำเนินงานอย่างมืออาชีพ",
            minutes: 15,
            thumbnail: "/images/courses/age-real-3.jpg",
          },
          {
            id: "mock-4",
            title: "บทที่ 4: การแก้ไขปัญหาหน้างานและกรณีศึกษา",
            minutes: 10,
            thumbnail: "/images/courses/age-real-4.jpg",
          },
          {
            id: "mock-5",
            title: "บทที่ 5: สรุปบทเรียนและแนวทางการสอบวัดผล",
            minutes: 8,
            thumbnail: "/images/courses/age-real-5.jpg",
          },
        ];

  const companyBadgeClass =
    c.company === "ABM"
      ? "bg-sky-50 text-sky-700 border border-sky-200/80"
      : c.company === "AAG+"
        ? "bg-amber-50 text-amber-700 border border-amber-200/80"
        : "bg-emerald-50 text-emerald-700 border border-emerald-200/80";

  return (
    // 1. โครงสร้างหลัก (Root): ความสูง h-[275px] บนมือถือ (2 คอลัมน์) และ sm:h-[360px] บนจอใหญ่
    <div
      className="group relative w-full h-[275px] sm:h-[360px] [perspective:1000px]"
      style={{ perspective: "1000px" }}
    >
      {/* กล่องใน (Inner Container): รองรับการหมุน 3D 180 องศา */}
      <div
        className={`relative w-full h-full transition-transform duration-700 [transform-style:preserve-3d] ${
          isFlipped ? "[transform:rotateY(180deg)]" : ""
        }`}
        style={{
          transformStyle: "preserve-3d",
          transform: isFlipped ? "rotateY(180deg)" : "rotateY(0deg)",
        }}
      >
        {/* ========================================================
            ด้านหน้าการ์ด (Front Face): รองรับ 2 คอลัมน์บนมือถืออย่างลงตัว
           ======================================================== */}
        <article
          onClick={handleFlip}
          className="absolute inset-0 w-full h-full [backface-visibility:hidden] z-10 flex flex-col bg-white rounded-xl sm:rounded-2xl shadow-xs border border-gray-200/80 overflow-hidden cursor-pointer select-none transition-all duration-300 hover:-translate-y-1 hover:shadow-md hover:border-emerald-200"
          style={{
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
          }}
          title="คลิกที่การ์ดเพื่อดูสารบัญบทเรียน (Playlist)"
        >
          {/* 2. รูปภาพหน้าปก (h-24 บนมือถือ / sm:h-36 บนจอใหญ่) */}
          <div className="relative h-24 sm:h-36 w-full overflow-hidden bg-slate-900 shrink-0">
            {isVideoMedia(coverSrc) ? (
              <video
                src={coverSrc}
                autoPlay
                muted
                loop
                playsInline
                className="w-full h-full object-cover block"
              />
            ) : (
              <Image
                src={coverSrc}
                alt={c.title}
                fill
                priority={priority}
                loading={priority ? undefined : "lazy"}
                unoptimized={coverSrc.startsWith("http")}
                sizes="(max-width: 640px) 50vw, (max-width: 1200px) 33vw, 25vw"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/15 to-black/10 pointer-events-none" />

            {/* Badge มุมซ้ายบน (ย่อขนาดบนมือถือ) */}
            <span className="absolute top-1.5 left-1.5 sm:top-2.5 sm:left-2.5 z-10 px-1.5 py-0.5 sm:px-2.5 rounded-full text-[8px] sm:text-[9px] font-bold tracking-wider uppercase bg-slate-900/75 text-white backdrop-blur-xs border border-white/15 truncate max-w-[78%]">
              {c.company === "ABM"
                ? "ABM · BIOMASS ACADEMY"
                : c.company === "AAG+"
                  ? "AGE AUTO GALLERY · ACADEMY"
                  : "AGE GROUP · ACADEMY"}
            </span>

            {/* ซ่อนข้อความ Grow your potential บนมือถือ แสดงเฉพาะจอ sm ขึ้นไป */}
            <span className="hidden sm:block absolute bottom-2.5 left-3 right-11 z-10 text-xs font-medium text-white/95 truncate drop-shadow-xs">
              {c.subtitle || "Grow your potential"}
            </span>

            {/* ปุ่มลูกศรมุมขวาล่าง */}
            <div
              className="absolute bottom-1.5 right-1.5 sm:bottom-2 sm:right-2.5 z-10 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-white/20 backdrop-blur-xs border border-white/25 text-white flex items-center justify-center transition-all group-hover:bg-emerald-700 group-hover:scale-110"
              title="คลิกเพื่อพลิกดูสารบัญบทเรียน (Playlist)"
            >
              <ArrowUpRight size={12} />
            </div>
          </div>

          {/* 3. เนื้อหาด้านหน้าการ์ด (p-2.5 sm:p-4 flex flex-col flex-1) */}
          <div className="p-2.5 sm:p-4 flex flex-col flex-1 justify-between min-h-0">
            <div>
              {/* กลุ่ม Tag: ซ่อน • ทุกระดับ บนมือถือ */}
              <div className="flex items-center gap-1 overflow-hidden whitespace-nowrap">
                <span
                  className={`text-[10px] sm:text-[11px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full shrink-0 ${companyBadgeClass}`}
                >
                  {c.company || "AGE"}
                </span>
                <span className="text-[10px] sm:text-[11px] font-medium px-1.5 sm:px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/60 truncate">
                  {c.category}
                </span>
                {c.level && (
                  <span className="hidden sm:inline text-[11px] text-gray-500 shrink-0">
                    • {c.level}
                  </span>
                )}
              </div>

              {/* ชื่อคอร์ส */}
              <h3
                className="text-xs sm:text-sm font-bold text-gray-900 line-clamp-2 min-h-[32px] sm:min-h-[40px] leading-snug mt-1.5 mb-0 group-hover:text-emerald-700 transition-colors"
                title={c.title}
              >
                {c.title}
              </h3>

              {/* ชื่อผู้สอน */}
              <p className="text-[10px] sm:text-xs text-gray-500 truncate mt-0.5 mb-0">
                {c.instructor}
              </p>
            </div>

            {/* 4. ส่วน Footer ด้านล่าง (เวลา/บทเรียน + แถบ Progress + ปุ่ม) */}
            <div className="mt-auto pt-1.5 sm:pt-2 border-t border-gray-100 space-y-1.5 shrink-0">
              <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-gray-500 truncate">
                <span className="inline-flex items-center gap-0.5 sm:gap-1">
                  <Clock size={11} className="text-gray-400 shrink-0" />
                  {c.duration} นาที
                </span>
                <span className="inline-flex items-center gap-0.5 sm:gap-1">
                  <BookOpen size={11} className="text-gray-400 shrink-0" />
                  {lessonList.length} บทเรียน
                </span>
              </div>

              {/* แถบ Progress Bar (h-1 sm:h-1.5) */}
              <div className="flex items-center gap-1.5 sm:gap-2">
                <div
                  className="flex-1 h-1 sm:h-1.5 bg-gray-100 rounded-full overflow-hidden"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      pct === 100 ? "bg-green-600" : "bg-emerald-600"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span
                  className={`text-[10px] sm:text-[11px] font-semibold shrink-0 whitespace-nowrap ${
                    pct === 100 ? "text-green-600" : "text-gray-500"
                  }`}
                >
                  {pct === 100 ? "จบแล้ว" : `${pct}%`}
                </span>
              </div>

              {/* ปุ่มด้านล่าง: บนมือถือปุ่มดูเนื้อหาแสดงเฉพาะไอคอน ส่วนปุ่มเข้าเรียนขยายเต็มพื้นที่ */}
              <div className="flex items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleFlip();
                  }}
                  className="px-2 sm:px-2.5 py-1.5 shrink-0 text-xs font-semibold rounded-lg border border-gray-200 hover:border-emerald-600 hover:bg-emerald-50 text-gray-700 hover:text-emerald-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  title="คลิกเพื่อพลิกดูรายชื่อบทเรียนในคอร์สนี้"
                  aria-label="ดูเนื้อหาบทเรียน"
                >
                  <RotateCw size={12} className="text-emerald-600 shrink-0" />
                  <span className="hidden sm:inline whitespace-nowrap">
                    ดูเนื้อหา ({lessonList.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openCourse(c);
                  }}
                  className="flex-1 py-1.5 px-2 text-[11px] sm:text-xs font-semibold rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white whitespace-nowrap flex items-center justify-center gap-1 shadow-2xs transition-all active:scale-[0.98] cursor-pointer"
                >
                  <Play size={11} className="fill-white shrink-0" />
                  <span>เข้าเรียน</span>
                </button>
              </div>
            </div>
          </div>
        </article>

        {/* ========================================================
            5. ด้านหลังการ์ด (Back Face - แสดง Playlist / Lessons)
           ======================================================== */}
        <article
          className="absolute inset-0 w-full h-full [backface-visibility:hidden] [transform:rotateY(180deg)] bg-white z-0 rounded-xl sm:rounded-2xl shadow-xl border border-gray-100 p-2.5 sm:p-4 flex flex-col justify-between overflow-hidden"
          style={{
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            transform: "rotateY(180deg)",
          }}
        >
          {/* ส่วนหัว (Header): ชื่อคอร์สและปุ่ม X ปิด */}
          <div className="flex items-center justify-between pb-1.5 sm:pb-2.5 border-b border-gray-100 shrink-0">
            <div className="min-w-0 pr-1.5">
              <span className="text-[9px] sm:text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 sm:px-2 py-0.5 rounded-full inline-block mb-0.5">
                {c.company || "AGE"} · สารบัญ ({lessonList.length})
              </span>
              <h4
                className="text-[11px] sm:text-sm font-bold text-gray-900 line-clamp-1 m-0"
                title={c.title}
              >
                {c.title}
              </h4>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleFlip();
              }}
              className="w-6 h-6 sm:w-7 sm:h-7 rounded-full text-gray-500 hover:text-gray-800 bg-gray-100/80 hover:bg-gray-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="ปิด / ย้อนกลับหน้าหลัก"
              aria-label="ปิดหน้ารายการบทเรียน"
            >
              <X size={13} />
            </button>
          </div>

          {/* ส่วนเนื้อหา (Video & PDF List / Body - Scrollable) */}
          <div className="flex-1 overflow-y-auto my-1.5 sm:my-2 pr-0.5 space-y-1.5 sm:space-y-2">
            {lessonList.map((lesson, idx) => {
              const isPdf =
                (lesson as any).type === "pdf" ||
                (!(lesson as any).videoUrl && Boolean((lesson as any).pdfUrl));

              const lessonPct = (() => {
                if (pct === 100) return 100;
                if (pct === 0) return 0;
                const step = 100 / lessonList.length;
                const completedCount = Math.floor(pct / step);
                if (idx < completedCount) return 100;
                if (idx === completedCount) {
                  if (isPdf) return 0;
                  const rem = Math.round(((pct % step) / step) * 100);
                  return rem > 0 ? rem : 50;
                }
                return 0;
              })();

              const progressColorClass =
                lessonPct === 100
                  ? "bg-green-600"
                  : lessonPct > 0
                    ? "bg-emerald-500"
                    : "bg-gray-200";

              return (
                <div
                  key={lesson.id || idx}
                  onClick={(e) => {
                    e.stopPropagation();
                    openCourse(c, idx);
                  }}
                  role="button"
                  tabIndex={0}
                  className="relative p-1.5 sm:p-2.5 bg-white border border-gray-100 rounded-lg sm:rounded-xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm hover:border-green-200 cursor-pointer group text-left select-none"
                >
                  <div className="flex items-start gap-1.5 sm:gap-2.5">
                    {/* ไอคอน: หากเป็น PDF แสดงไอคอนเอกสาร FileText ในกรอบสีแดงอ่อน/ส้มอ่อน หากเป็นวิดีโอแสดงไอคอน Play */}
                    {isPdf ? (
                      <div className="w-5 h-5 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-rose-50 text-rose-600 border border-rose-200/80 flex items-center justify-center shrink-0 transition-all duration-200 group-hover:bg-rose-100 shadow-2xs mt-0.5 sm:mt-0">
                        <FileText size={11} />
                      </div>
                    ) : (
                      <div className="w-5 h-5 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 transition-all duration-200 group-hover:bg-green-600 shadow-2xs mt-0.5 sm:mt-0">
                        <Play size={10} className="ml-0.5 fill-current" />
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      {/* ชื่อบทเรียน, ป้าย PDF และ ตัวเลขเปอร์เซ็นต์ */}
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <p className="text-[11px] sm:text-xs font-bold text-gray-800 group-hover:text-emerald-900 line-clamp-1 m-0">
                            {lesson.title || `บทที่ ${idx + 1}`}
                          </p>
                          {isPdf && (
                            <span className="px-1 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/70 text-[8px] sm:text-[9px] font-bold uppercase shrink-0">
                              PDF
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-[10px] sm:text-[11px] font-semibold shrink-0 ${
                            lessonPct === 100
                              ? "text-green-600"
                              : lessonPct > 0
                                ? "text-emerald-600"
                                : "text-gray-400"
                          }`}
                        >
                          {lessonPct}%
                        </span>
                      </div>

                      {/* Mini Progress Bar */}
                      <div className="w-full bg-gray-100 h-1 sm:h-1.5 rounded-full overflow-hidden mb-1">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${progressColorClass}`}
                          style={{ width: `${lessonPct}%` }}
                        />
                      </div>

                      {/* เวลาและสถานะของบทเรียน */}
                      <div className="flex items-center justify-between text-[9px] sm:text-[10px] text-gray-400">
                        <span className="flex items-center gap-0.5 sm:gap-1">
                          <Clock size={9} />
                          {lesson.minutes
                            ? `${lesson.minutes} นาที`
                            : isPdf
                              ? "เอกสาร PDF"
                              : "วิดีโอ"}
                        </span>
                        {lessonPct === 100 && (
                          <span className="hidden sm:inline text-[10px] font-medium text-green-600">
                            {isPdf ? "อ่านจบแล้ว 100%" : "เรียนจบแล้ว"}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ส่วนท้าย (Footer): ปุ่ม Action ย้อนกลับ และ เริ่มเรียน */}
          <div className="pt-1.5 sm:pt-2.5 border-t border-gray-100 flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleFlip();
              }}
              className="py-1 sm:py-1.5 px-2 sm:px-3 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[10px] sm:text-xs font-semibold whitespace-nowrap shadow-2xs transition-all cursor-pointer"
            >
              กลับ
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openCourse(c);
              }}
              className="flex-1 py-1 sm:py-1.5 px-2 sm:px-3 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-[10px] sm:text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap shadow-xs transition-all active:scale-[0.98] cursor-pointer"
            >
              <Play size={10} className="fill-white shrink-0" />
              <span className="truncate">เริ่มเรียน</span>
            </button>
          </div>
        </article>
      </div>
    </div>
  );
}
