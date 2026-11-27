"use client";
import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Search,
  Leaf,
  ArrowUpRight,
  Compass,
  Clock,
  Award,
  Layers,
  X,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import {
  type PublicCourse,
  normalizeCompanyCode,
  resolveCourseCompany,
  sortCoursesLatestFirst,
} from "../../lib/types";
import { useCompany } from "../../lib/company-context";
import { courseHasQuiz } from "../../lib/course-progress";
import CourseCard from "../CourseCard";

type StatusFilter = "all" | "not_started" | "in_progress" | "completed";
type SortOption = "latest" | "duration_asc" | "progress_desc";

export interface CatalogViewProps {
  courses: PublicCourse[];
  filtered: PublicCourse[];
  query: string;
  setQuery: (q: string) => void;
  category: string;
  setCategory: (cat: string) => void;
  dynamicCategories?: string[];
  percent: (c: PublicCourse) => number;
  isCompleted?: (c: PublicCourse) => boolean;
  openCourse: (c: PublicCourse, lessonIndex?: number) => void;
}

export default function CatalogView({
  courses,
  filtered,
  query,
  setQuery,
  category,
  setCategory,
  dynamicCategories,
  percent,
  isCompleted,
  openCourse,
}: CatalogViewProps) {
  const { activeCompany, companyInfo } = useCompany();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("latest");
  const [flippedCardId, setFlippedCardId] = useState<string | null>(null);
  const [fetchedCategories, setFetchedCategories] = useState<string[]>([]);

  useEffect(() => {
    if (dynamicCategories && dynamicCategories.length > 0) return;
    let cancelled = false;
    const url = activeCompany
      ? `/api/categories?company=${encodeURIComponent(activeCompany)}`
      : "/api/categories";
    fetch(url, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.ok) return;
        const names: string[] = Array.isArray(data.names)
          ? data.names.map(String).filter(Boolean)
          : [];
        setFetchedCategories(names);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeCompany, dynamicCategories]);

  // Sort courses with the latest created courses first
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

  // Catalog metrics for inline summary chips
  const metrics = useMemo(() => {
    const total = companyCourses.length;
    const totalMinutes = companyCourses.reduce(
      (sum, c) => sum + (Number(c.duration) || 0),
      0,
    );
    const completed = companyCourses.filter((c) => checkCompleted(c)).length;
    const inProgress = companyCourses.filter(
      (c) => !checkCompleted(c) && percent(c) > 0,
    ).length;
    const notStarted = Math.max(0, total - completed - inProgress);
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      total,
      totalMinutes,
      completed,
      inProgress,
      notStarted,
      completionPct,
    };
  }, [companyCourses, percent, isCompleted]);

  // รวมรายชื่อหมวดหมู่แบบ Dynamic จาก GET /api/categories และหมวดหมู่ที่มีอยู่ในคอร์สจริง พร้อมตัวเลขจำนวนคอร์ส
  const categoryItems = useMemo(() => {
    const counts = new Map<string, number>();
    for (const course of companyCourses) {
      const cat = (course.category || "").trim();
      if (cat && cat !== "ทั้งหมด") {
        counts.set(cat, (counts.get(cat) || 0) + 1);
      }
    }
    const apiNames =
      dynamicCategories && dynamicCategories.length > 0
        ? dynamicCategories
        : fetchedCategories;
    const mergedNames = Array.from(
      new Set([
        ...apiNames.map((n) => n.trim()).filter((n) => Boolean(n) && n !== "ทั้งหมด"),
        ...Array.from(counts.keys()),
      ]),
    );
    return [
      { name: "ทั้งหมด", count: companyCourses.length },
      ...mergedNames.map((name) => ({ name, count: counts.get(name) || 0 })),
    ];
  }, [companyCourses, dynamicCategories, fetchedCategories]);

  // Apply progress status filter & sort preference cleanly on top of parent search/category filters
  const displayCourses = useMemo(() => {
    const byStatus = companyFiltered.filter((course) => {
      const p = percent(course);
      const done = checkCompleted(course);
      if (statusFilter === "not_started") return !done && p === 0;
      if (statusFilter === "in_progress") return !done && p > 0;
      if (statusFilter === "completed") return done;
      return true;
    });

    if (sortBy === "duration_asc") {
      return [...byStatus].sort(
        (a, b) => (Number(a.duration) || 0) - (Number(b.duration) || 0),
      );
    }
    if (sortBy === "progress_desc") {
      return [...byStatus].sort((a, b) => {
        const doneDiff = Number(checkCompleted(b)) - Number(checkCompleted(a));
        if (doneDiff !== 0) return doneDiff;
        return percent(b) - percent(a);
      });
    }
    return byStatus;
  }, [companyFiltered, percent, statusFilter, sortBy, isCompleted]);

  const hasActiveFilters =
    category !== "ทั้งหมด" ||
    query.trim() !== "" ||
    statusFilter !== "all" ||
    sortBy !== "latest";

  const resetAllFilters = () => {
    setCategory("ทั้งหมด");
    setQuery("");
    setStatusFilter("all");
    setSortBy("latest");
  };

  return (
    <>
      <section className="catalog-section">
        <div className="catalog-control-dock">
          <div className="catalog-dock-accent" aria-hidden="true" />
          <div className="catalog-dock-glow" aria-hidden="true" />

          <div className="catalog-toolbar-top">
            <div className="catalog-toolbar-title">
              <div className="catalog-title-icon">
                <Layers size={21} />
              </div>
              <div className="catalog-title-copy">
                <span className="catalog-dock-eyebrow">
                  <Compass size={12} />
                  <span>EXPLORE &amp; GROW · {companyInfo.shortName.toUpperCase()}</span>
                </span>
                <h2>
                  คลังคอร์สเรียนทั้งหมด
                  <span className="catalog-total-pill">
                    {displayCourses.length} หลักสูตร
                  </span>
                </h2>
                <p>
                  {hasActiveFilters
                    ? `กำลังแสดง ${displayCourses.length} จากทั้งหมด ${companyCourses.length} หลักสูตรที่ตรงกับเงื่อนไข`
                    : "คัดสรรหลักสูตรคุณภาพตามสายงาน พร้อมแบบทดสอบรับใบประกาศนียบัตร"}
                </p>
              </div>
            </div>

            <div className="catalog-toolbar-right">
              <div className="catalog-quick-stats" aria-label="สรุปภาพรวมคลังคอร์สเรียน">
                <div className="catalog-stat-chip">
                  <BookOpen size={13} />
                  <span>กำลังเรียน</span>
                  <strong>{metrics.inProgress}</strong>
                </div>
                <div className="catalog-stat-chip">
                  <Clock size={13} />
                  <span>เวลารวม</span>
                  <strong>{metrics.totalMinutes} นาที</strong>
                </div>
                <div className="catalog-stat-chip highlight">
                  <Award size={13} />
                  <span>สำเร็จแล้ว</span>
                  <strong>
                    {metrics.completed}/{metrics.total} ({metrics.completionPct}%)
                  </strong>
                </div>
              </div>

              <div className="catalog-toolbar-actions">
                <label className="catalog-search-box">
                  <Search size={16} className="catalog-search-icon" />
                  <input
                    aria-label="ค้นหาคอร์ส"
                    placeholder="ค้นหาชื่อคอร์ส หรือทักษะที่สนใจ…"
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

                <label className="catalog-sort-box" aria-label="เรียงลำดับคอร์สเรียน">
                  <SlidersHorizontal size={14} className="catalog-sort-icon" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                  >
                    <option value="latest">เรียงตาม: ล่าสุด</option>
                    <option value="duration_asc">ระยะเวลา: สั้นไปยาว</option>
                    <option value="progress_desc">ความคืบหน้า: สูงสุด</option>
                  </select>
                </label>
              </div>
            </div>
          </div>

          <div className="catalog-filter-row">
            <div className="catalog-categories" role="tablist" aria-label="หมวดหมู่คอร์สเรียน">
              {categoryItems.map((item) => (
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

            <div className="catalog-filter-right">
              <div className="catalog-status-group" role="group" aria-label="กรองตามสถานะการเรียน">
                {(
                  [
                    { id: "all", label: "ทุกสถานะ", count: metrics.total },
                    { id: "not_started", label: "ยังไม่เริ่ม", count: metrics.notStarted },
                    { id: "in_progress", label: "กำลังเรียน", count: metrics.inProgress },
                    { id: "completed", label: "เรียนจบแล้ว", count: metrics.completed },
                  ] as const
                ).map((tab) => (
                  <button
                    type="button"
                    key={tab.id}
                    className={`catalog-status-btn ${statusFilter === tab.id ? "selected" : ""}`}
                    onClick={() => setStatusFilter(tab.id)}
                  >
                    <span>{tab.label}</span>
                    <small>{tab.count}</small>
                  </button>
                ))}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  className="catalog-reset-btn"
                  onClick={resetAllFilters}
                >
                  <RotateCcw size={13} />
                  <span>ล้างตัวกรอง</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4">
          {displayCourses.map((c, index) => (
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
        {!displayCourses.length && (
          <div className="empty">
            <Sparkles size={34} />
            <h3>ไม่พบคอร์สที่ตรงกับเงื่อนไขที่เลือก</h3>
            <p>ลองเปลี่ยนคำค้นหา หมวดหมู่ หรือสถานะการเรียนดูอีกครั้ง</p>
            <button
              type="button"
              className="secondary"
              onClick={resetAllFilters}
            >
              แสดงคอร์สทั้งหมด
            </button>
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

