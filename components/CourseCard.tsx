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
  const isFlipped = controlledFlipped !== undefined ? controlledFlipped : internalFlipped;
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

  return (
    // โครงสร้างหลัก (Root): perspective 1000px
    <div
      className="group relative w-full h-[500px] [perspective:1000px]"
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
            ด้านหน้าการ์ด (Front Face): กดที่ตำแหน่งไหนก็ได้เพื่อพลิก
           ======================================================== */}
        <article
          onClick={handleFlip}
          className="course-card absolute inset-0 w-full h-full [backface-visibility:hidden] z-10 flex flex-col justify-between bg-white rounded-xl shadow-xs border border-slate-200/90 overflow-hidden cursor-pointer select-none transition-shadow hover:shadow-md"
          style={{
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
          }}
          title="คลิกที่การ์ดเพื่อดูสารบัญบทเรียน (Playlist)"
        >
          <div>
            {/* รูปภาพ / วิดีโอหน้าปก */}
            <div className="course-art relative aspect-[16/9] w-full overflow-hidden">
              {isVideoMedia(coverSrc) ? (
                <video
                  src={coverSrc}
                  autoPlay
                  muted
                  loop
                  playsInline
                  className="course-art-bg-img"
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
              ) : (
                <Image
                  src={coverSrc}
                  alt={c.title}
                  fill
                  priority={priority}
                  loading={priority ? undefined : "lazy"}
                  unoptimized={coverSrc.startsWith("http")}
                  sizes="(max-width: 760px) 100vw, (max-width: 1200px) 50vw, 33vw"
                  className="course-art-bg-img object-cover transition-transform duration-500 hover:scale-105"
                />
              )}
              <span className="course-art-overlay" />
              <span className="art-kicker">
                {c.company === "ABM"
                  ? "ABM · BIOMASS ACADEMY"
                  : c.company === "AAG+"
                    ? "AGE AUTO GALLERY · ACADEMY"
                    : "AGE GROUP · ACADEMY"}
              </span>
              <span className="art-caption">{c.subtitle || "AGE GROUP LMS"}</span>

              {/* ปุ่มลูกศรแสดงสัญลักษณ์คลิกพลิกการ์ด */}
              <div
                className="art-arrow z-10 transition-transform hover:scale-115"
                title="คลิกเพื่อพลิกดูสารบัญบทเรียน (Playlist)"
              >
                <ArrowUpRight size={18} />
              </div>
            </div>

            {/* เนื้อหาการ์ด */}
            <div className="course-body p-4 sm:p-5">
              <div className="course-meta flex items-center gap-1.5 flex-wrap mb-2">
                <span className={`course-company-pill company-${(c.company || "AGE").toLowerCase().replace("+", "-plus")}`}>
                  {c.company || "AGE"}
                </span>
                <span className="course-category-tag">{c.category}</span>
                {c.level && <span className="course-level-tag">{c.level}</span>}
              </div>

              <div
                className="title-button text-left font-extrabold text-slate-900 text-base line-clamp-2 hover:text-emerald-700 transition"
                title={c.title}
              >
                {c.title}
              </div>

              <p className="instructor text-xs text-slate-500 mt-1">{c.instructor}</p>
            </div>
          </div>

          {/* ส่วนท้ายของการ์ดด้านหน้า พร้อมปุ่มดูบทเรียน (Flip) และ Progress Bar */}
          <div className="p-4 sm:p-5 pt-0 border-t border-slate-100 mt-auto space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 pt-3">
              <span className="inline-flex items-center gap-1">
                <Clock size={13} className="text-slate-400" />
                {c.duration} นาที
              </span>
              <span className="inline-flex items-center gap-1">
                <BookOpen size={13} className="text-slate-400" />
                {lessonList.length} บทเรียน
              </span>
            </div>

            {/* แถบ Progress Bar */}
            <div className="card-progress">
              <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <i style={{ width: pct + "%" }} />
              </div>
              <small className={pct === 100 ? "completed" : ""}>
                {pct === 100 ? "เรียนจบแล้ว" : `เรียนแล้ว ${pct}%`}
              </small>
            </div>

            {/* ปุ่มกดพลิกการ์ด (Flip) และปุ่มเข้าเรียนโดยตรง */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleFlip();
                }}
                className="w-full py-2 px-2.5 rounded-xl border border-slate-200 hover:border-emerald-600 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                title="คลิกเพื่อพลิกดูรายชื่อบทเรียนในคอร์สนี้"
              >
                <RotateCw size={13} className="text-emerald-600 shrink-0" />
                <span>ดูเนื้อหา ({lessonList.length})</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openCourse(c);
                }}
                className="w-full py-2 px-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition active:scale-[0.98] cursor-pointer"
              >
                <Play size={13} className="fill-white shrink-0" />
                <span>เข้าเรียน</span>
              </button>
            </div>
          </div>
        </article>

        {/* ========================================================
            ด้านหลังการ์ด (Back Face - แสดง Playlist / Lessons)
           ======================================================== */}
        <article
          className="absolute inset-0 w-full h-full [backface-visibility:hidden] [transform:rotateY(180deg)] bg-white z-0 rounded-2xl shadow-2xl border border-gray-100 p-4 sm:p-5 flex flex-col justify-between overflow-hidden"
          style={{
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            transform: "rotateY(180deg)",
          }}
        >
          {/* ส่วนหัว (Header): ชื่อคอร์สและปุ่ม X ปิด / ย้อนกลับ */}
          <div className="flex items-center justify-between pb-3 border-b border-gray-100 shrink-0">
            <div className="min-w-0 pr-2">
              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full inline-block mb-1">
                {c.company || "AGE"} · สารบัญบทเรียน ({lessonList.length})
              </span>
              <h4 className="text-xs sm:text-sm font-bold text-gray-900 line-clamp-1" title={c.title}>
                {c.title}
              </h4>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleFlip();
              }}
              className="w-8 h-8 rounded-full text-gray-500 hover:text-gray-800 bg-gray-100/80 hover:bg-gray-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="ปิด / ย้อนกลับหน้าหลัก"
              aria-label="ปิดหน้ารายการบทเรียน"
            >
              <X size={16} />
            </button>
          </div>

          {/* ส่วนเนื้อหา (Video List / Body - Scrollable Card-in-Card) */}
          <div className="flex-1 overflow-y-auto my-3 pr-1 space-y-3">
            {lessonList.map((lesson, idx) => {
              // คำนวณเปอร์เซ็นต์ความคืบหน้ารายบทเรียน (Mock & Actual Progress)
              const lessonPct = (() => {
                if (pct === 100) return 100;
                if (pct === 0) return 0;
                // กระจายความคืบหน้าตามสัดส่วนคอร์ส (เช่น 100%, 60%, 0%)
                const step = 100 / lessonList.length;
                const completedCount = Math.floor(pct / step);
                if (idx < completedCount) return 100;
                if (idx === completedCount) {
                  const rem = Math.round(((pct % step) / step) * 100);
                  return rem > 0 ? rem : 50;
                }
                return 0;
              })();

              // สีกำกับแถบ Progress ตามสถานะ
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
                  className="relative p-3 bg-white border border-gray-100 rounded-xl transition-all duration-200 hover:-translate-y-1 hover:shadow-md hover:border-green-200 cursor-pointer group text-left select-none"
                >
                  <div className="flex items-start gap-2.5">
                    {/* ไอคอน Play สีเขียว */}
                    <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 transition-all duration-200 group-hover:bg-green-600 group-hover:scale-105 shadow-xs">
                      <Play size={13} className="ml-0.5 fill-current" />
                    </div>

                    <div className="flex-1 min-w-0">
                      {/* ชื่อบทเรียน และ ตัวเลขเปอร์เซ็นต์ */}
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <p className="text-xs font-bold text-gray-800 group-hover:text-emerald-900 truncate">
                          {lesson.title || `บทที่ ${idx + 1}`}
                        </p>
                        <span
                          className={`text-xs font-semibold shrink-0 ml-1.5 ${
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
                      <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden mb-1.5">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${progressColorClass}`}
                          style={{ width: `${lessonPct}%` }}
                        />
                      </div>

                      {/* เวลาของวิดีโอนี้ */}
                      <div className="flex items-center justify-between text-[10px] text-gray-400">
                        <span className="flex items-center gap-1">
                          <Clock size={10} />
                          {lesson.minutes ? `${lesson.minutes} นาที` : "วิดีโอบทเรียน"}
                        </span>
                        {lessonPct === 100 && (
                          <span className="text-[10px] font-medium text-green-600">
                            เรียนจบแล้ว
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
          <div className="pt-3 border-t border-gray-100 flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleFlip();
              }}
              className="py-2.5 px-3.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold shadow-xs hover:shadow transition-all cursor-pointer"
            >
              ย้อนกลับ
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openCourse(c);
              }}
              className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm hover:shadow-md transition-all active:scale-[0.98] cursor-pointer"
            >
              <Play size={13} className="fill-white" />
              <span>เริ่มเรียนหลักสูตรนี้</span>
            </button>
          </div>
        </article>
      </div>
    </div>
  );
}
