"use client";
import { useMemo, useState } from "react";
import Image from "next/image";
import {
  BookOpen,
  Search,
  Leaf,
  ArrowUpRight,
  Play,
  Award,
  Flame,
  Sparkles,
  SlidersHorizontal,
  RotateCcw,
  X,
} from "lucide-react";
import {
  type PublicUser,
  type PublicCourse,
  type View,
  normalizeCompanyCode,
  resolveCourseCompany,
  sortCoursesLatestFirst,
} from "../../lib/types";
import { useCompany } from "../../lib/company-context";
import { courseHasQuiz } from "../../lib/course-progress";
import CourseCard, { getCourseCoverImage } from "../CourseCard";

type MySortOption = "in_progress_first" | "progress_desc" | "progress_asc" | "latest";

export interface MyCoursesViewProps {
  user?: PublicUser;
  courses: PublicCourse[];
  filtered: PublicCourse[];
  certified?: PublicCourse[];
  minutes?: number;
  query: string;
  setQuery: (q: string) => void;
  category: string;
  setCategory: (cat: string) => void;
  percent: (c: PublicCourse) => number;
  isCompleted?: (c: PublicCourse) => boolean;
  openCourse: (c: PublicCourse, lessonIndex?: number) => void;
  setCertificate?: (course: PublicCourse | null) => void;
  navigate: (v: View) => void;
}

export default function MyCoursesView({
  courses,
  filtered,
  query,
  setQuery,
  category,
  setCategory,
  percent,
  isCompleted,
  openCourse,
  navigate,
}: MyCoursesViewProps) {
  const { activeCompany } = useCompany();
  const [sortBy, setSortBy] = useState<MySortOption>("in_progress_first");
  const [flippedCardId, setFlippedCardId] = useState<string | null>(null);

  const companyCourses = useMemo(() => {
    const target = normalizeCompanyCode(activeCompany);
    const list = courses.filter(
      (c) => normalizeCompanyCode(resolveCourseCompany(c)) === target,
    );
    return sortCoursesLatestFirst(list);
  }, [courses, activeCompany]);

  const companyFiltered = useMemo(() => {
    const target = normalizeCompanyCode(activeCompany);
    const list = filtered.filter(
      (c) => normalizeCompanyCode(resolveCourseCompany(c)) === target,
    );
    return sortCoursesLatestFirst(list);
  }, [filtered, activeCompany]);

  const checkCompleted = (course: PublicCourse) =>
    isCompleted
      ? isCompleted(course)
      : !courseHasQuiz(course) && percent(course) >= 100;

  // All courses started by this user in the active company
  const allMyCourses = useMemo(
    () => companyCourses.filter((c) => percent(c) > 0),
    [companyCourses, percent],
  );

  const inProgressCourses = useMemo(
    () =>
      allMyCourses
        .filter((c) => !checkCompleted(c) && percent(c) > 0)
        .sort((a, b) => percent(b) - percent(a)),
    [allMyCourses, percent, isCompleted],
  );

  const completedCourses = useMemo(
    () => allMyCourses.filter((c) => checkCompleted(c)),
    [allMyCourses, percent, isCompleted],
  );

  // Featured course to resume right away (highest progress among incomplete courses)
  const upNextCourse = inProgressCourses[0] || null;
  const upNextRawPct = upNextCourse ? percent(upNextCourse) : 0;
  const upNextAwaitingQuiz = Boolean(
    upNextCourse && upNextRawPct >= 100 && !checkCompleted(upNextCourse),
  );
  const upNextPct = upNextAwaitingQuiz ? 95 : upNextRawPct;

  // Categories with counts specifically from the user's started courses
  const myCategoryItems = useMemo(() => {
    const counts = new Map<string, number>();
    for (const course of allMyCourses) {
      if (course.category) {
        counts.set(course.category, (counts.get(course.category) || 0) + 1);
      }
    }
    return [
      { name: "ทั้งหมด", count: allMyCourses.length },
      ...Array.from(counts.entries()).map(([name, count]) => ({ name, count })),
    ];
  }, [allMyCourses]);

  // Filtered and sorted personal courses
  const displayMyCourses = useMemo(() => {
    const base = companyFiltered.filter((c) => percent(c) > 0);

    if (sortBy === "in_progress_first") {
      return [...base].sort((a, b) => {
        const aInProg = !checkCompleted(a) && percent(a) > 0 ? 1 : 0;
        const bInProg = !checkCompleted(b) && percent(b) > 0 ? 1 : 0;
        if (aInProg !== bInProg) return bInProg - aInProg;
        return percent(b) - percent(a);
      });
    }
    if (sortBy === "progress_desc") {
      return [...base].sort((a, b) => {
        const doneDiff = Number(checkCompleted(b)) - Number(checkCompleted(a));
        if (doneDiff !== 0) return doneDiff;
        return percent(b) - percent(a);
      });
    }
    if (sortBy === "progress_asc") {
      return [...base].sort((a, b) => {
        const doneDiff = Number(checkCompleted(a)) - Number(checkCompleted(b));
        if (doneDiff !== 0) return doneDiff;
        return percent(a) - percent(b);
      });
    }
    return base;
  }, [companyFiltered, percent, sortBy, isCompleted]);

  const hasActiveFilters =
    category !== "ทั้งหมด" ||
    query.trim() !== "" ||
    sortBy !== "in_progress_first";

  const resetMyFilters = () => {
    setCategory("ทั้งหมด");
    setQuery("");
    setSortBy("in_progress_first");
  };

  return (
    <>
      {/* 1. Personal "Continue Where You Left Off" Spotlight Card */}
      {upNextCourse ? (
        <section className="my-upnext-spotlight" aria-label="คอร์สที่กำลังเรียนค้างไว้">
          <div className="my-upnext-thumb" onClick={() => openCourse(upNextCourse)}>
            <Image
              src={getCourseCoverImage(upNextCourse)}
              alt={upNextCourse.title}
              fill
              sizes="(max-width: 760px) 100vw, 280px"
              unoptimized={getCourseCoverImage(upNextCourse).startsWith("http")}
              className="my-upnext-img"
            />
            <div className="my-upnext-thumb-overlay" />
            <span className="my-upnext-pct-badge">
              {upNextAwaitingQuiz ? "รอทำแบบทดสอบ" : `เรียนแล้ว ${upNextPct}%`}
            </span>
          </div>

          <div className="my-upnext-body">
            <div className="my-upnext-top">
              <span className="my-upnext-kicker">
                <Flame size={13} />
                <span>
                  {upNextAwaitingQuiz
                    ? "เรียนบทเรียนครบแล้ว · เหลือทำแบบทดสอบวัดผลเพื่อจบคอร์ส"
                    : `เรียนต่อจากที่ค้างไว้ · อีกเพียง ${100 - upNextPct}% จะเรียนจบคอร์สนี้`}
                </span>
              </span>
              <span className="my-upnext-cat">{upNextCourse.category}</span>
            </div>

            <h2 onClick={() => openCourse(upNextCourse)}>{upNextCourse.title}</h2>
            <p>
              {upNextCourse.description ||
                `ผู้สอน: ${upNextCourse.instructor} · ระยะเวลา ${upNextCourse.duration} นาที (${upNextCourse.lessons.length} บทเรียน)`}
            </p>

            <div className="my-upnext-footer">
              <div className="my-upnext-progress-wrap">
                <div className="my-upnext-progress-labels">
                  <span>ความคืบหน้าของคุณในคอร์สนี้</span>
                  <strong>{upNextAwaitingQuiz ? "รอสอบวัดผล" : `${upNextPct}%`}</strong>
                </div>
                <div className="my-upnext-progress-bar">
                  <span style={{ width: `${upNextPct}%` }} />
                </div>
              </div>

              <button
                type="button"
                className="my-upnext-cta"
                onClick={() => openCourse(upNextCourse)}
              >
                <Play size={15} fill="currentColor" />
                <span>{upNextAwaitingQuiz ? "ทำแบบทดสอบ" : "เรียนต่อให้จบ"}</span>
              </button>
            </div>
          </div>
        </section>
      ) : completedCourses.length > 0 ? (
        <section className="my-allclear-banner" aria-label="สถานะเรียนจบครบ">
          <div className="my-allclear-left">
            <div className="my-allclear-icon">
              <Award size={22} />
            </div>
            <div>
              <strong>คุณเรียนจบครบทุกคอร์สที่เริ่มไว้แล้ว!</strong>
              <p>
                สะสมความสำเร็จแล้ว {completedCourses.length} หลักสูตร สามารถทบทวนบทเรียนเดิมหรือดูใบประกาศนียบัตรของคุณได้ทันที
              </p>
            </div>
          </div>
          <div className="my-allclear-actions">
            <button
              type="button"
              className="my-allclear-btn secondary"
              onClick={() => navigate("certificates")}
            >
              <Award size={15} />
              <span>ดูใบประกาศของฉัน</span>
            </button>
            <button
              type="button"
              className="my-allclear-btn primary"
              onClick={() => navigate("catalog")}
            >
              <span>สำรวจคอร์สใหม่</span>
              <ArrowUpRight size={16} />
            </button>
          </div>
        </section>
      ) : null}

      {/* 2. Personal Course Filter & Search Dock */}
      <section className="catalog-section">
        <div className="catalog-control-dock">
          <div className="catalog-filter-row" style={{ paddingTop: 0 }}>
            <div className="catalog-categories" role="tablist" aria-label="หมวดหมู่คอร์สของฉัน">
              {myCategoryItems.map((item) => (
                <button
                  type="button"
                  key={item.name}
                  className={`catalog-cat-btn ${category === item.name ? "selected" : ""}`}
                  onClick={() => setCategory(item.name)}
                >
                  <span>{item.name}</span>
                  <span className="catalog-cat-count">{item.count}</span>
                </button>
              ))}
            </div>

            <div className="catalog-toolbar-actions">
              <label className="catalog-search-box">
                <Search size={16} className="catalog-search-icon" />
                <input
                  aria-label="ค้นหาคอร์สของฉัน"
                  placeholder="ค้นหาในคอร์สของฉัน…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query.trim() !== "" && (
                  <button
                    type="button"
                    className="catalog-search-clear"
                    onClick={() => setQuery("")}
                    aria-label="ล้างคำค้นหา"
                  >
                    <X size={13} />
                  </button>
                )}
              </label>

              <label className="catalog-sort-box" aria-label="เรียงลำดับคอร์สของฉัน">
                <SlidersHorizontal size={14} className="catalog-sort-icon" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as MySortOption)}
                >
                  <option value="in_progress_first">เรียงตาม: เรียนค้างไว้ก่อน</option>
                  <option value="progress_desc">ความคืบหน้า: มากไปน้อย</option>
                  <option value="progress_asc">ความคืบหน้า: น้อยไปมาก</option>
                  <option value="latest">เรียงตาม: ล่าสุด</option>
                </select>
              </label>

              {hasActiveFilters && (
                <button
                  type="button"
                  className="catalog-reset-btn"
                  onClick={resetMyFilters}
                >
                  <RotateCcw size={13} />
                  <span>รีเซ็ตมุมมองของฉัน</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4">
          {displayMyCourses.map((c, index) => (
            <CourseCard
              key={c.id}
              course={c}
              percent={percent}
              isCompleted={checkCompleted(c)}
              openCourse={openCourse}
              priority={index <= 2}
              isFlipped={flippedCardId === c.id}
              onFlip={() => setFlippedCardId(flippedCardId === c.id ? null : c.id)}
            />
          ))}
        </div>

        {!displayMyCourses.length && (
          <div className="empty">
            {allMyCourses.length === 0 ? (
              <>
                <BookOpen size={36} />
                <h3>คุณยังไม่มีคอร์สที่เริ่มเรียนในคลังส่วนตัว</h3>
                <p>เลือกหลักสูตรที่สนใจจากคลังคอร์สเรียนเพื่อเริ่มสะสมความก้าวหน้าของคุณ</p>
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    resetMyFilters();
                    navigate("catalog");
                  }}
                >
                  สำรวจคอร์สทั้งหมด
                </button>
              </>
            ) : (
              <>
                <Sparkles size={34} />
                <h3>ไม่พบคอร์สของคุณที่ตรงกับตัวกรอง</h3>
                <p>ลองเปลี่ยนหมวดหมู่ หรือล้างคำค้นหาเพื่อดูคอร์สทั้งหมดของคุณ</p>
                <button
                  type="button"
                  className="secondary"
                  onClick={resetMyFilters}
                >
                  แสดงคอร์สของฉันทั้งหมด
                </button>
              </>
            )}
          </div>
        )}
      </section>

      <div className="bottom-banner">
        <span className="banner-icon">
          <Leaf />
        </span>
        <div>
          <b>การเรียนรู้ไม่มีเส้นชัย มีแต่ก้าวต่อไป</b>
          <p>เลือกเรียนวันละนิด แล้วคุณจะเห็นการเปลี่ยนแปลง</p>
        </div>
        <span>
          GROW AT YOUR OWN PACE <ArrowUpRight size={18} />
        </span>
      </div>
    </>
  );
}

