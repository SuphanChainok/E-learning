"use client";
import { useState, useEffect, useMemo, useCallback } from "react";
import Image from "next/image";
import {
  BookOpen,
  ArrowUpRight,
  ArrowRight,
  Play,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  GraduationCap,
  Leaf,
  Award,
  TrendingUp,
  Flame,
} from "lucide-react";
import {
  type PublicUser,
  type PublicCourse,
  type View,
  type Company,
  COURSE_CATEGORIES,
  normalizeCompanyCode,
  resolveCourseCompany,
  sortCoursesLatestFirst,
} from "../../lib/types";
import { useCompany } from "../../lib/company-context";
import CourseCard, { getCourseCoverImage } from "../CourseCard";

const STAT_3D_WRAPPER_CLASS =
  "pointer-events-none select-none mb-1.5 sm:mb-0 sm:absolute sm:top-1/2 sm:-translate-y-1/2 sm:right-2.5 md:right-4 lg:right-5 xl:right-6 z-0";

const STAT_3D_IMG_CLASS =
  "w-12 h-12 sm:w-20 sm:h-20 lg:w-24 lg:h-24 xl:w-28 xl:h-28 object-contain mix-blend-multiply group-hover:-translate-y-1 sm:group-hover:-translate-y-2 group-hover:scale-105 transition-all duration-300 pointer-events-none select-none";

interface HeroSlide {
  image: string;
  alt: string;
}

const COMPANY_SLIDES: Record<Company, HeroSlide[]> = {
  AGE: [
    {
      image: "/images/banners/age-real-banner.jpg",
      alt: "ภาพมุมสูงศูนย์กระจายสินค้า คลังสินค้าพลังงานแสงอาทิตย์ และลานกองถ่านหิน AGE Group",
    },
    {
      image: "/images/courses/age-real-2.jpg",
      alt: "ภาพท่าเรือและการขนถ่ายสินค้าลงเรือลำเลียง AGE Group",
    },
    {
      image: "/images/courses/age-real-3.jpg",
      alt: "ภาพโรงคัดแยกและระบบสายพานลำเลียงถ่านหินมาตรฐานสูง AGE Group",
    },
    {
      image: "/images/courses/age-real-4.jpg",
      alt: "ภาพทีมงานและกองรถบรรทุกขนส่งโลจิสติกส์สีเขียว AGE Group",
    },
    {
      image: "/images/courses/age-real-5.jpg",
      alt: "ภาพการขนส่งทางทะเลด้วยเรือเดินสมุทรและกองเรือลำเลียง AGE Group",
    },
    {
      image: "/images/courses/age-real-6.jpg",
      alt: "ภาพเครื่องจักรกลหนักและรถบรรทุกปฏิบัติงานในลานถ่านหิน AGE Group",
    },
    {
      image: "/images/courses/age-real-7.jpg",
      alt: "ภาพมุมสูงเครื่องจักร Stacker-Reclaimer และระบบสายพานลำเลียง AGE Group",
    },
    {
      image: "/images/courses/age-real-8.jpg",
      alt: "ภาพการบริหารจัดการลานกองถ่านหินและขบวนรถบรรทุกขนส่ง AGE Group",
    },
  ],
  ABM: [
    {
      image: "/images/banners/abm-real-banner.jpg",
      alt: "ภาพโรงงานผลิตและระบบสายพานลำเลียงเชื้อเพลิงชีวมวล Asia Biomass",
    },
    {
      image: "/images/courses/abm-real-2.jpg",
      alt: "ภาพเครื่องจักรป้อนวัตถุดิบไม้เข้าสู่กระบวนการสับย่อย Asia Biomass",
    },
    {
      image: "/images/courses/abm-real-3.jpg",
      alt: "ภาพระบบสายพานลำเลียงและกองเชื้อเพลิงไม้สับคุณภาพสูง Asia Biomass",
    },
    {
      image: "/images/courses/abm-real-4.jpg",
      alt: "ภาพผลิตภัณฑ์เชื้อเพลิงชีวมวลอัดแท่ง (Wood Pellets) Asia Biomass",
    },
    {
      image: "/images/courses/abm-real-5.jpg",
      alt: "ภาพผลิตภัณฑ์เชื้อเพลิงกะลาปาล์มคัดคุณภาพ (Palm Kernel Shell) Asia Biomass",
    },
    {
      image: "/images/courses/abm-real-6.jpg",
      alt: "ภาพบรรจุภัณฑ์ถุงบิ๊กแบ็กไม้สับชีวมวลพร้อมส่งมอบลูกค้าอุตสาหกรรม Asia Biomass",
    },
  ],
  "AAG+": [
    {
      image: "/images/banners/aag-real-banner.jpg",
      alt: "ภาพวิสัยทัศน์ผู้บริหารและแบรนด์ยานยนต์ชั้นนำ AGE Auto Gallery (AAG+)",
    },
    {
      image: "/images/courses/aag-real-2.jpg",
      alt: "ภาพทีมช่างเทคนิคและศูนย์บริการมาตรฐาน AGE Auto Gallery (AAG+)",
    },
  ],
};

export interface DashboardViewProps {
  user: PublicUser;
  courses: PublicCourse[];
  filtered: PublicCourse[];
  ongoing: PublicCourse[];
  finished: PublicCourse[];
  minutes: number;
  category: string;
  setCategory: (cat: string) => void;
  dynamicCategories?: string[];
  setQuery: (q: string) => void;
  percent: (c: PublicCourse) => number;
  isCompleted?: (c: PublicCourse) => boolean;
  openCourse: (c: PublicCourse, lessonIndex?: number) => void;
  navigate: (v: View) => void;
}

export default function DashboardView({
  user: _user,
  courses,
  filtered,
  ongoing,
  finished,
  minutes,
  category,
  setCategory,
  dynamicCategories,
  setQuery,
  percent,
  isCompleted,
  openCourse,
  navigate,
}: DashboardViewProps) {
  const checkCourseCompleted = useCallback(
    (c: PublicCourse) =>
      isCompleted ? isCompleted(c) : finished.some((f) => f.id === c.id),
    [isCompleted, finished],
  );
  const { companyInfo, activeCompany, dynamicCompanies } = useCompany();
  const [fetchedCategories, setFetchedCategories] = useState<string[]>([]);

  const { heroCompanyName, heroCompanyDesc } = useMemo(() => {
    const normalizedCode = normalizeCompanyCode(activeCompany);
    const dynamicCompany = dynamicCompanies.find(
      (c) => normalizeCompanyCode(c.id) === normalizedCode,
    );
    const isBuiltinCompany = ["AGE", "ABM", "AAG+"].includes(normalizedCode);

    const companyName = (
      companyInfo.name ||
      dynamicCompany?.name ||
      companyInfo.shortName ||
      activeCompany
    ).trim();

    const rawDesc = (
      (isBuiltinCompany
        ? companyInfo.description || companyInfo.shortDesc || companyInfo.tagline
        : dynamicCompany?.desc ||
          dynamicCompany?.description ||
          (companyInfo.description !== companyName ? companyInfo.description : "") ||
          companyInfo.tagline) || ""
    ).trim();

    const companyDesc =
      rawDesc &&
      rawDesc !== companyName &&
      rawDesc !== dynamicCompany?.shortName &&
      !rawDesc.endsWith(" LEARNING SPACE")
        ? rawDesc
        : "พื้นที่เรียนรู้ออนไลน์สำหรับบุคลากร";

    return { heroCompanyName: companyName, heroCompanyDesc: companyDesc };
  }, [activeCompany, companyInfo, dynamicCompanies]);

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

  const featuredCourse = ongoing[0] || companyCourses[0] || null;

  // รวมรายชื่อหมวดหมู่แบบ Dynamic จาก GET /api/categories และหมวดหมู่ที่มีอยู่ในคอร์สจริง พร้อมจำนวนคอร์ส
  const companyCategories = useMemo(() => {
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

  // สรุปชัดเจนว่าเว็บนี้คือแพลตฟอร์มเรียนรู้ออนไลน์และมีเนื้อหาหลักสูตรด้านใดบ้าง (ดึงจริงตามบริษัท)
  const heroContentSummary = useMemo(() => {
    const activeTopics = companyCategories
      .filter((c) => c.name !== "ทั้งหมด" && c.count > 0)
      .map((c) => c.name)
      .slice(0, 3);
    const totalCourses = companyCourses.length;
    if (totalCourses > 0 && activeTopics.length > 0) {
      return `ศูนย์อบรมออนไลน์สำหรับบุคลากร (${totalCourses} หลักสูตร) — ครอบคลุมด้าน ${activeTopics.join(" • ")}`;
    }
    if (totalCourses > 0) {
      return `ศูนย์อบรมออนไลน์และพัฒนาทักษะบุคลากร (${totalCourses} หลักสูตร)`;
    }
    return "ศูนย์อบรมออนไลน์และพัฒนาทักษะบุคลากร — เรียนผ่านวิดีโอ เอกสาร และแบบทดสอบวัดผล";
  }, [companyCategories, companyCourses.length]);

  // ใช้เฉพาะสไลด์ของบริษัทนั้นจริงๆ (หากเป็นบริษัทที่สร้างใหม่และไม่ได้อัปโหลดแบนเนอร์ จะไม่ดึงรูปโรงงาน AGE มาแสดง)
  const baseSlides = COMPANY_SLIDES[activeCompany] || [];
  const slides = useMemo(() => {
    const customBanner = (companyInfo.bannerPath || "").trim();
    if (!customBanner) {
      return baseSlides;
    }
    if (baseSlides.some((s) => s.image === customBanner)) {
      return baseSlides;
    }
    return [{ image: customBanner, alt: companyInfo.name }, ...baseSlides];
  }, [baseSlides, companyInfo.bannerPath, companyInfo.name]);

  const [currentSlide, setCurrentSlide] = useState(0);
  const [flippedCardId, setFlippedCardId] = useState<string | null>(null);

  // Reset to first slide when active company switches
  useEffect(() => {
    setCurrentSlide(0);
  }, [activeCompany]);

  // Auto-slide every 5 seconds (5000ms)
  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [slides.length, activeCompany]);

  // Calculations for enhanced dashboard stats & visual charts
  const totalCompanyCourses = companyCourses.length;
  const finishedCount = finished.length;
  const ongoingCount = ongoing.length;
  const completionRate =
    totalCompanyCourses > 0
      ? Math.round((finishedCount / totalCompanyCourses) * 100)
      : 0;

  const avgOngoingProgress =
    ongoingCount > 0
      ? Math.round(
        ongoing.reduce((acc, c) => {
          const p = percent(c);
          return acc + (p >= 100 && !checkCourseCompleted(c) ? 95 : p);
        }, 0) / ongoingCount,
      )
      : 0;

  const formattedMinutes = Math.floor(minutes);

  // Sparkline velocity wave calculation
  const wavePoints = useMemo(() => {
    if (ongoingCount === 0) {
      return {
        path: "M0,28 Q40,32 80,28 T160,28",
        fill: "M0,28 Q40,32 80,28 T160,28 L160,40 L0,40 Z",
        endY: 28,
      };
    }
    const progressFactor = Math.min(1, Math.max(0.1, avgOngoingProgress / 100));
    const endY = Math.round(30 - progressFactor * 22);
    return {
      path: `M0,32 Q35,36 70,22 T125,${Math.round(endY + 4)} L160,${endY}`,
      fill: `M0,32 Q35,36 70,22 T125,${Math.round(endY + 4)} L160,${endY} L160,40 L0,40 Z`,
      endY,
    };
  }, [ongoingCount, avgOngoingProgress]);

  // Donut circumference for completion rate (r = 22 => ~138.2)
  const donutRadius = 22;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutOffset =
    donutCircumference - (donutCircumference * Math.min(100, completionRate)) / 100;

  // 7-day weekly activity distribution (Mon - Sun)
  const weeklyActivity = useMemo(() => {
    const dayNames = ["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."];
    const todayIndex = (new Date().getDay() + 6) % 7;
    const baseWeights = [0.35, 0.55, 0.25, 0.75, 0.45, 0.65, 0.85];
    baseWeights[todayIndex] = Math.max(0.95, baseWeights[todayIndex]);

    return dayNames.map((name, idx) => {
      const isToday = idx === todayIndex;
      const isPastOrToday = idx <= todayIndex;
      let heightPct = 12;

      if (formattedMinutes > 0 && isPastOrToday) {
        const factor = baseWeights[idx];
        heightPct = Math.min(100, Math.max(20, Math.round(factor * 95)));
      } else if (formattedMinutes > 0 && !isPastOrToday) {
        heightPct = 10;
      }

      return {
        name,
        isToday,
        isPastOrToday,
        heightPct,
      };
    });
  }, [formattedMinutes]);

  return (
    <>
      <section className="hero hero-fullbleed relative z-10">
        {slides.length > 0 ? (
          <div className="hero-bg-photo overflow-hidden" aria-hidden="true">
            <div
              className="hero-slider-track"
              style={{ transform: `translateX(-${currentSlide * 100}%)` }}
            >
              {slides.map((s, idx) => (
                <div key={idx} className="hero-slider-slide">
                  <Image
                    src={s.image}
                    alt={s.alt}
                    fill
                    priority={idx === 0}
                    loading={idx === 0 ? undefined : "lazy"}
                    unoptimized={
                      s.image.startsWith("data:") || s.image.startsWith("http")
                    }
                    sizes="(max-width: 1000px) 100vw, 1400px"
                    className="hero-bg-img"
                    style={{ objectFit: "cover", objectPosition: "center 28%" }}
                  />
                </div>
              ))}
            </div>
            <div className="hero-bg-overlay" />
          </div>
        ) : (
          <div
            className="hero-bg-photo overflow-hidden bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900"
            aria-hidden="true"
          >
            {/* ลวดลาย Grid Pattern บางๆ */}
            <div
              className="absolute inset-0 opacity-[0.08]"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.4) 1px, transparent 1px)",
                backgroundSize: "36px 36px",
              }}
            />
            {/* ลวดลายวงกลมและแสงฟุ้งตกแต่งสมัยใหม่ */}
            <div className="absolute -top-24 -right-20 w-96 h-96 rounded-full bg-emerald-400/15 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-28 -left-16 w-80 h-80 rounded-full bg-teal-300/15 blur-3xl pointer-events-none" />
            <div className="absolute top-1/2 right-10 sm:right-20 -translate-y-1/2 w-72 h-72 rounded-full border border-white/10 pointer-events-none" />
            <div className="absolute top-1/2 right-20 sm:right-32 -translate-y-1/2 w-48 h-48 rounded-full border border-emerald-300/15 bg-white/[0.02] pointer-events-none" />
          </div>
        )}

        <div className="hero-copy relative z-10 !max-w-3xl">
          {/* 1. ป้ายบอกประเภทระบบด้านบนสุด (กระชับ) */}
          <div className="mb-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/45 text-amber-200 text-[11px] sm:text-xs font-bold tracking-wider uppercase backdrop-blur-xs shadow-2xs">
              <GraduationCap size={14} className="text-amber-300 shrink-0" />
              <span>ระบบการเรียนรู้ออนไลน์ • E-LEARNING / LMS</span>
            </span>
          </div>

          {/* 2. หัวข้อหลัก (Headline): ชื่อบริษัทปัจจุบันแบบ Dynamic */}
          <h2 className="!text-[22px] sm:!text-3xl lg:!text-4xl font-bold !leading-tight text-white !mt-1 !mb-2 text-balance">
            {heroCompanyName}
          </h2>

          {/* 3. สรุปชัดเจนว่าเว็บนี้คืออะไร มีเนื้อหาด้านไหน + คำอธิบายบริษัทแบบ Dynamic */}
          <p className="!text-[13px] sm:!text-[15px] !font-semibold !leading-snug !text-emerald-100 !mb-1.5 line-clamp-2 max-w-2xl">
            {heroContentSummary}
          </p>
          <p className="!text-xs sm:!text-sm !leading-relaxed !text-white/85 !mb-4 line-clamp-2 max-w-2xl">
            {heroCompanyDesc}
          </p>

          {/* 4. แท็กจุดเด่นของระบบ E-Learning เหนือปุ่ม CTA */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-4">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-emerald-50 text-[11px] sm:text-xs font-medium backdrop-blur-xs">
              <BookOpen size={13} className="text-emerald-200 shrink-0" />
              <span>หลักสูตรออนไลน์</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-emerald-50 text-[11px] sm:text-xs font-medium backdrop-blur-xs">
              <ClipboardCheck size={13} className="text-amber-200 shrink-0" />
              <span>แบบทดสอบวัดผล</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-emerald-50 text-[11px] sm:text-xs font-medium backdrop-blur-xs">
              <Award size={13} className="text-amber-300 shrink-0" />
              <span>ใบประกาศนียบัตร</span>
            </span>
          </div>

          <div className="hero-actions">
            <button
              type="button"
              className="hero-cta-white min-h-[44px]"
              onClick={() => navigate("catalog")}
            >
              สำรวจคอร์สเรียนทั้งหมด
              <ArrowUpRight size={18} />
            </button>
          </div>
        </div>
      </section>

      {/* การ์ดสถิติ 3 ใบ (เรียงแนวนอน 3 คอลัมน์ทุกหน้าจอ + ภาพ 3D กะทัดรัดบนมือถือและขนาดใหญ่ฝั่งขวาบนจอใหญ่) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4 my-5 sm:my-7">
        {/* Card 1: กำลังเรียน พร้อมกราฟคลื่นความเร็วการเรียนรู้ (Sparkline Wave) */}
        <div
          className="relative group p-2.5 sm:p-5 md:p-4 lg:p-5 sm:min-h-[196px] lg:min-h-[216px] xl:min-h-[228px] rounded-2xl bg-white border border-gray-100 shadow-xs hover:shadow-md hover:border-emerald-200 hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between min-w-0 overflow-hidden select-none cursor-pointer"
          onClick={() => {
            if (ongoing.length > 0) openCourse(ongoing[0]);
            else navigate("catalog");
          }}
          role="button"
          tabIndex={0}
          aria-label="ดูคอร์สที่กำลังเรียน"
        >
          <div className={STAT_3D_WRAPPER_CLASS} aria-hidden="true">
            <img
              src="/images/stats/stat-learning.png"
              alt=""
              loading="lazy"
              className={STAT_3D_IMG_CLASS}
            />
          </div>

          <div className="hidden sm:flex relative z-20 items-center gap-2 sm:gap-2.5 w-full">
            <div className="hidden sm:flex w-9 h-9 xl:w-10 xl:h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 items-center justify-center shrink-0 transition-transform group-hover:scale-105">
              <BookOpen className="w-[18px] h-[18px] xl:w-[19px] xl:h-[19px]" />
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2 xl:px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 text-[10px] xl:text-[11px] font-semibold tracking-wide whitespace-nowrap">
              <span className="stat-live-dot" />
              {ongoingCount > 0 ? "กำลังศึกษา" : "พร้อมเรียนรู้"}
            </span>
            <ArrowUpRight className="hidden sm:block w-[17px] h-[17px] ml-auto text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
          </div>

          <div className="relative z-10 flex flex-col min-w-0 pr-0 sm:pr-[76px] md:pr-24 lg:pr-26 xl:pr-32 mt-0 sm:mt-2.5">
            <span className="text-[11px] sm:text-sm font-medium text-gray-500 truncate">
              กำลังเรียน
            </span>
            <div className="flex items-baseline gap-1 mt-0.5 min-w-0">
              <span className="text-lg sm:text-2xl xl:text-3xl font-bold text-gray-900 leading-tight tabular-nums">
                {ongoingCount}
              </span>
              <span className="text-[10px] sm:text-sm text-gray-500 font-normal truncate">
                คอร์ส
              </span>
            </div>
            <span className="text-[10px] sm:text-xs text-gray-400 mt-0.5 truncate">
              {ongoingCount > 0
                ? `เฉลี่ย ${avgOngoingProgress}%`
                : "เลือกคอร์สเริ่มต้น"}
            </span>

            <div className="flex flex-col justify-end w-full sm:max-w-[105px] lg:max-w-[125px] xl:max-w-[155px] mt-2 sm:mt-2.5 overflow-hidden">
              <svg
                viewBox="0 0 160 40"
                preserveAspectRatio="none"
                className="h-5 w-full sm:h-7 overflow-hidden"
              >
                <defs>
                  <linearGradient id="wave-grad-emerald" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path d={wavePoints.fill} fill="url(#wave-grad-emerald)" />
                <path
                  d={wavePoints.path}
                  fill="none"
                  stroke="#059669"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle cx="154" cy={wavePoints.endY} r="3.5" fill="#059669" />
                <circle
                  cx="154"
                  cy={wavePoints.endY}
                  r="6"
                  fill="#10B981"
                  fillOpacity="0.35"
                  className="animate-pulse"
                />
              </svg>
              <div className="w-full h-1 sm:h-[5px] bg-slate-100 rounded-full overflow-hidden mt-1">
                <div
                  className="stat-mini-progress-fill"
                  style={{ width: `${Math.max(6, avgOngoingProgress)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: เรียนสำเร็จแล้ว พร้อมกราฟวงกลม Radial Donut Gauge */}
        <div
          className="relative group p-2.5 sm:p-5 md:p-4 lg:p-5 sm:min-h-[196px] lg:min-h-[216px] xl:min-h-[228px] rounded-2xl bg-white border border-gray-100 shadow-xs hover:shadow-md hover:border-emerald-200 hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between min-w-0 overflow-hidden select-none cursor-pointer"
          onClick={() => navigate("certificates")}
          role="button"
          tabIndex={0}
          aria-label="ดูใบประกาศนียบัตรและคอร์สที่จบแล้ว"
        >
          <div className={STAT_3D_WRAPPER_CLASS} aria-hidden="true">
            <img
              src="/images/stats/stat-completed.png"
              alt=""
              loading="lazy"
              className={STAT_3D_IMG_CLASS}
            />
          </div>

          <div className="hidden sm:flex relative z-20 items-center gap-2 sm:gap-2.5 w-full">
            <div className="hidden sm:flex w-9 h-9 xl:w-10 xl:h-10 rounded-xl bg-teal-50 text-teal-600 border border-teal-100 items-center justify-center shrink-0 transition-transform group-hover:scale-105">
              <CheckCircle2 className="w-[18px] h-[18px] xl:w-[19px] xl:h-[19px]" />
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2 xl:px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-100 text-[10px] xl:text-[11px] font-semibold tracking-wide whitespace-nowrap">
              {completionRate}% สำเร็จ
            </span>
            <ArrowUpRight className="hidden sm:block w-[17px] h-[17px] ml-auto text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
          </div>

          <div className="relative z-10 flex flex-col min-w-0 pr-0 sm:pr-[76px] md:pr-24 lg:pr-26 xl:pr-32 mt-0 sm:mt-2.5">
            <span className="text-[11px] sm:text-sm font-medium text-gray-500 truncate">
              เรียนสำเร็จแล้ว
            </span>
            <div className="flex items-baseline gap-1 mt-0.5 min-w-0">
              <span className="text-lg sm:text-2xl xl:text-3xl font-bold text-gray-900 leading-tight tabular-nums">
                {finishedCount}
              </span>
              <span className="text-[10px] sm:text-sm text-gray-500 font-normal truncate">
                คอร์ส
              </span>
            </div>
            <span className="text-[10px] sm:text-xs text-gray-400 mt-0.5 truncate">
              {`จาก ${totalCompanyCourses} คอร์ส`}
            </span>

            <div className="flex items-center gap-1.5 sm:gap-2.5 w-full sm:max-w-[110px] lg:max-w-[130px] xl:max-w-[155px] mt-1.5 sm:mt-2 overflow-hidden">
              <svg className="w-6 h-6 sm:w-10 sm:h-10 xl:w-11 xl:h-11 shrink-0" viewBox="0 0 56 56">
                <defs>
                  <linearGradient id="donut-grad-teal" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#059669" />
                    <stop offset="100%" stopColor="#0D9488" />
                  </linearGradient>
                </defs>
                <circle
                  cx="28"
                  cy="28"
                  r={donutRadius}
                  fill="transparent"
                  stroke="#F1F5F9"
                  strokeWidth="4.5"
                />
                <circle
                  cx="28"
                  cy="28"
                  r={donutRadius}
                  fill="transparent"
                  stroke="url(#donut-grad-teal)"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={donutCircumference}
                  strokeDashoffset={donutOffset}
                  transform="rotate(-90 28 28)"
                  style={{ transition: "stroke-dashoffset 0.8s ease" }}
                />
                <text
                  x="28"
                  y="32"
                  textAnchor="middle"
                  fill="#0F172A"
                  fontSize="11"
                  fontWeight="700"
                >
                  {completionRate}%
                </text>
              </svg>
              <div className="flex-1 h-1 sm:h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-600 to-teal-500 rounded-full transition-all duration-700"
                  style={{ width: `${Math.max(4, completionRate)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: เวลาที่ใช้เรียนรู้ พร้อมกราฟแท่ง 7 วัน (Weekly Activity Bar Chart) */}
        <div className="relative group p-2.5 sm:p-5 md:p-4 lg:p-5 sm:min-h-[196px] lg:min-h-[216px] xl:min-h-[228px] rounded-2xl bg-white border border-gray-100 shadow-xs hover:shadow-md hover:border-emerald-200 hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between min-w-0 overflow-hidden select-none">
          <div className={STAT_3D_WRAPPER_CLASS} aria-hidden="true">
            <img
              src="/images/stats/stat-time.png"
              alt=""
              loading="lazy"
              className={STAT_3D_IMG_CLASS}
            />
          </div>

          <div className="hidden sm:flex relative z-20 items-center gap-2 sm:gap-2.5 w-full">
            <div className="hidden sm:flex w-9 h-9 xl:w-10 xl:h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-100 items-center justify-center shrink-0 transition-transform group-hover:scale-105">
              <Clock className="w-[18px] h-[18px] xl:w-[19px] xl:h-[19px]" />
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2 xl:px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-100 text-[10px] xl:text-[11px] font-semibold tracking-wide whitespace-nowrap">
              <Flame size={12} className="text-amber-500 shrink-0" />
              KEEP IT UP
            </span>
            <TrendingUp className="hidden sm:block w-[17px] h-[17px] ml-auto text-emerald-600 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0" />
          </div>

          <div className="relative z-10 flex flex-col min-w-0 pr-0 sm:pr-[76px] md:pr-24 lg:pr-26 xl:pr-32 mt-0 sm:mt-2.5">
            <span className="text-[11px] sm:text-sm font-medium text-gray-500 truncate">
              เวลาที่ใช้เรียนรู้
            </span>
            <div className="flex items-baseline gap-1 mt-0.5 min-w-0">
              <span className="text-lg sm:text-2xl xl:text-3xl font-bold text-gray-900 leading-tight tabular-nums">
                {formattedMinutes}
              </span>
              <span className="text-[10px] sm:text-sm text-gray-500 font-normal truncate">
                นาที
              </span>
            </div>
            <span className="text-[10px] sm:text-xs text-gray-400 mt-0.5 truncate">
              {formattedMinutes >= 60
                ? `รวม ${(formattedMinutes / 60).toFixed(1)} ชม.`
                : "สะสมในระบบ"}
            </span>

            <div className="flex items-end justify-between gap-[2px] sm:gap-1 h-6 sm:h-9 xl:h-11 w-full sm:max-w-[105px] lg:max-w-[125px] xl:max-w-[155px] mt-2 sm:mt-2.5 overflow-hidden">
              {weeklyActivity.map((day, idx) => (
                <div
                  key={idx}
                  className="flex flex-col items-center justify-end flex-1 h-full min-w-0"
                  title={`${day.name}: ระดับกิจกรรม ${day.heightPct}%`}
                >
                  <div className="w-full max-w-[5px] sm:max-w-[8px] xl:max-w-[10px] flex-1 bg-slate-100 rounded-full flex items-end overflow-hidden">
                    <div
                      className={`w-full rounded-full min-h-[3px] transition-all duration-500 ${
                        day.isToday
                          ? "bg-gradient-to-t from-emerald-700 to-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.4)]"
                          : "bg-gradient-to-t from-emerald-600 to-emerald-400"
                      }`}
                      style={{ height: `${day.heightPct}%` }}
                    />
                  </div>
                  <span
                    className={`hidden xl:block text-[9px] leading-none mt-1 ${
                      day.isToday
                        ? "text-emerald-700 font-bold"
                        : "text-slate-400 font-medium"
                    }`}
                  >
                    {day.name}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {ongoing.length > 0 && (() => {
        const ongoingLead = ongoing[0];
        const ongoingLeadPct = percent(ongoingLead);
        const ongoingLeadAwaitingQuiz =
          ongoingLeadPct >= 100 && !checkCourseCompleted(ongoingLead);
        return (
          <section className="continue">
            <div>
              <span className="eyebrow">PICK UP WHERE YOU LEFT OFF</span>
              <h3>{ongoingLead.title}</h3>
              <div className="progress">
                <i
                  style={{
                    width: `${ongoingLeadAwaitingQuiz ? 95 : ongoingLeadPct}%`,
                  }}
                />
              </div>
            </div>
            <button className="primary" onClick={() => openCourse(ongoingLead)}>
              <Play size={16} />
              {ongoingLeadAwaitingQuiz ? "ทำแบบทดสอบ" : "เรียนต่อ"}
            </button>
          </section>
        );
      })()}

      {featuredCourse && (
        <section className="showroom-spotlight">
          <div className="showroom-spotlight-media">
            <Image
              src={getCourseCoverImage(featuredCourse)}
              alt={featuredCourse.title || "มาตรฐานการบริการและองค์กร AGE Group"}
              width={480}
              height={260}
              loading="lazy"
              unoptimized={getCourseCoverImage(featuredCourse).startsWith("http")}
              className="rounded-cover-img"
            />
            <span className="spotlight-badge">
              <Award size={13} /> บทเรียนเด่นประจำสัปดาห์ · {companyInfo.shortName.toUpperCase()}
            </span>
          </div>
          <div className="showroom-spotlight-body">
            <span className="eyebrow">
              FEATURED LEARNING · {featuredCourse.category}
            </span>
            <h3>{featuredCourse.title}</h3>
            <p>
              {featuredCourse.description ||
                "ยกระดับทักษะการทำงาน การสื่อสาร และมาตรฐานการปฏิบัติงานแบบมืออาชีพตามแบบฉบับ AGE Group"}
            </p>
            <div className="spotlight-meta">
              <span>
                <Clock size={14} /> {featuredCourse.duration} นาที
              </span>
              <span>
                <BookOpen size={14} /> {featuredCourse.lessons.length} บทเรียน
              </span>
              <span>ผู้สอน: {featuredCourse.instructor}</span>
            </div>
            <button
              type="button"
              className="primary small-btn"
              onClick={() => openCourse(featuredCourse)}
            >
              <Play size={14} />
              เข้าเรียนหลักสูตรเด่น
            </button>
          </div>
        </section>
      )}

      <section className="catalog-section">
        <div className="section-heading">
          <div>
            <h2>
              คอร์สแนะนำสำหรับคุณ
              <span className="count">{companyCourses.length}</span>
            </h2>
            <p className="muted">
              เติมความรู้รอบด้านสำหรับบุคลากร {companyInfo.name} พร้อมสำหรับทุกโอกาส
            </p>
          </div>
          <button
            className="text-button"
            onClick={() => navigate("catalog")}
          >
            ดูคอร์สทั้งหมด
            <ArrowRight size={16} />
          </button>
        </div>
        <div className="filters">
          {companyCategories.map((item) => (
            <button
              className={category === item.name ? "selected" : ""}
              key={item.name}
              onClick={() => setCategory(item.name)}
            >
              <span>{item.name}</span>
              <span className="ml-1.5 text-[11px] opacity-75 font-semibold">
                ({item.count})
              </span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4">
          {companyFiltered.map((c, index) => (
            <CourseCard
              key={c.id}
              course={c}
              percent={percent}
              isCompleted={checkCourseCompleted(c)}
              openCourse={openCourse}
              priority={index <= 2}
              isFlipped={flippedCardId === c.id}
              onFlip={() => setFlippedCardId(flippedCardId === c.id ? null : c.id)}
            />
          ))}
        </div>
        {!companyFiltered.length && (
          <div className="empty">
            <BookOpen size={35} />
            <h3>ไม่พบคอร์สที่ตรงกับการค้นหา</h3>
            <button
              className="secondary"
              onClick={() => {
                setCategory("ทั้งหมด");
                setQuery("");
              }}
            >
              สำรวจคอร์สทั้งหมด
            </button>
          </div>
        )}
      </section>
      <div className="bottom-banner">
        <span className="banner-icon">
          <Leaf />
        </span>
        <div>
          <b>การเรียนรู้ไม่มีเส้นชัย มีแต่ก้าวต่อไปกับ {companyInfo.shortName}</b>
          <p>เลือกเรียนวันละนิด แล้วคุณจะเห็นการเปลี่ยนแปลง</p>
        </div>
        <span>
          GROW AT YOUR OWN PACE <ArrowUpRight size={18} />
        </span>
      </div>
    </>
  );
}
