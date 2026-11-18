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
  Clock,
  Sparkles,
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
  setQuery: (q: string) => void;
  percent: (c: PublicCourse) => number;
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
  setQuery,
  percent,
  openCourse,
  navigate,
}: DashboardViewProps) {
  const { companyInfo, activeCompany } = useCompany();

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

  // Derive categories dynamically from the active company's actual courses
  const companyCategories = [
    "ทั้งหมด",
    ...Array.from(
      new Set(companyCourses.map((c) => c.category).filter(Boolean)),
    ),
  ];

  const baseSlides = COMPANY_SLIDES[activeCompany] || COMPANY_SLIDES.AGE;
  const slides = useMemo(() => {
    if (baseSlides.some((s) => s.image === companyInfo.bannerPath)) {
      return baseSlides;
    }
    return [
      { image: companyInfo.bannerPath, alt: companyInfo.name },
      ...baseSlides,
    ];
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
        ongoing.reduce((acc, c) => acc + percent(c), 0) / ongoingCount,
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
                  sizes="(max-width: 1000px) 100vw, 1400px"
                  className="hero-bg-img"
                  style={{ objectFit: "cover", objectPosition: "center 28%" }}
                />
              </div>
            ))}
          </div>
          <div className="hero-bg-overlay" />
        </div>

        <div className="hero-copy relative z-10">
          <span className="hero-label">
            <Sparkles size={13} /> {companyInfo.name}
          </span>
          <h2 className="text-3xl font-bold leading-tight md:text-5xl text-white">
            เติมทักษะให้วันนี้
            <br />
            <em className="font-normal italic">ต่อยอดโอกาสในวันหน้า.</em>
          </h2>
          <div className="hero-desc-box">
            <p className="hero-short-desc">
              <b>{companyInfo.shortDesc}</b>
            </p>
            <p className="hero-full-desc hidden sm:block">
              {companyInfo.fullDesc}
            </p>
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

      <div className="stats">
        {/* Card 1: กำลังเรียน พร้อมกราฟคลื่นความเร็วการเรียนรู้ (Sparkline Wave) */}
        <div
          className="stat-card-modern group"
          onClick={() => {
            if (ongoing.length > 0) openCourse(ongoing[0]);
            else navigate("catalog");
          }}
          role="button"
          tabIndex={0}
          aria-label="ดูคอร์สที่กำลังเรียน"
          style={{ cursor: "pointer" }}
        >
          <div className="stat-card-top">
            <div className="stat-icon-wrapper emerald">
              <BookOpen size={19} />
            </div>
            <span className="stat-pill-badge emerald">
              <span className="stat-live-dot" />
              {ongoingCount > 0 ? "กำลังศึกษา" : "พร้อมเรียนรู้"}
            </span>
            <ArrowUpRight size={17} className="stat-corner-arrow" />
          </div>

          <div className="stat-card-body">
            <div className="stat-metric-block">
              <span className="stat-label">กำลังเรียน</span>
              <div className="stat-number">
                {ongoingCount} <small>คอร์ส</small>
              </div>
              <span className="stat-subtext">
                {ongoingCount > 0
                  ? `เฉลี่ยเสร็จแล้ว ${avgOngoingProgress}%`
                  : "เลือกคอร์สเพื่อเริ่มต้น"}
              </span>
            </div>

            <div className="stat-chart-container wave-chart">
              <svg
                viewBox="0 0 160 40"
                preserveAspectRatio="none"
                className="w-full h-10 overflow-visible"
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
                <circle cx="160" cy={wavePoints.endY} r="3.5" fill="#059669" />
                <circle
                  cx="160"
                  cy={wavePoints.endY}
                  r="6"
                  fill="#10B981"
                  fillOpacity="0.35"
                  className="animate-pulse"
                />
              </svg>
              <div className="stat-mini-progress-track">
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
          className="stat-card-modern group"
          onClick={() => navigate("certificates")}
          role="button"
          tabIndex={0}
          aria-label="ดูใบประกาศนียบัตรและคอร์สที่จบแล้ว"
          style={{ cursor: "pointer" }}
        >
          <div className="stat-card-top">
            <div className="stat-icon-wrapper teal">
              <CheckCircle2 size={19} />
            </div>
            <span className="stat-pill-badge teal">
              {completionRate}% สำเร็จ
            </span>
            <ArrowUpRight size={17} className="stat-corner-arrow" />
          </div>

          <div className="stat-card-body">
            <div className="stat-metric-block">
              <span className="stat-label">เรียนสำเร็จแล้ว</span>
              <div className="stat-number">
                {finishedCount} <small>คอร์ส</small>
              </div>
              <span className="stat-subtext">
                {`จากทั้งหมด ${totalCompanyCourses} หลักสูตร`}
              </span>
            </div>

            <div className="stat-chart-container donut-chart">
              <svg className="w-14 h-14" viewBox="0 0 56 56">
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
            </div>
          </div>
        </div>

        {/* Card 3: เวลาที่ใช้เรียนรู้ พร้อมกราฟแท่ง 7 วัน (Weekly Activity Bar Chart) */}
        <div className="stat-card-modern group">
          <div className="stat-card-top">
            <div className="stat-icon-wrapper amber">
              <Clock size={19} />
            </div>
            <span className="stat-pill-badge amber">
              <Flame size={12} className="text-amber-500" />
              KEEP IT UP
            </span>
            <TrendingUp size={17} className="stat-corner-arrow text-emerald-600" />
          </div>

          <div className="stat-card-body">
            <div className="stat-metric-block">
              <span className="stat-label">เวลาที่ใช้เรียนรู้</span>
              <div className="stat-number">
                {formattedMinutes} <small>นาที</small>
              </div>
              <span className="stat-subtext">
                {formattedMinutes >= 60
                  ? `รวม ${(formattedMinutes / 60).toFixed(1)} ชั่วโมง`
                  : "สะสมในระบบ"}
              </span>
            </div>

            <div className="stat-chart-container bar-chart">
              <div className="weekly-bars-wrapper">
                {weeklyActivity.map((day, idx) => (
                  <div key={idx} className="weekly-bar-col" title={`${day.name}: ระดับกิจกรรม ${day.heightPct}%`}>
                    <div className="weekly-bar-track">
                      <div
                        className={`weekly-bar-fill ${day.isToday ? "today-bar" : ""}`}
                        style={{ height: `${day.heightPct}%` }}
                      />
                    </div>
                    <span className={`weekly-bar-label ${day.isToday ? "today-label" : ""}`}>
                      {day.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {ongoing.length > 0 && (
        <section className="continue">
          <div>
            <span className="eyebrow">PICK UP WHERE YOU LEFT OFF</span>
            <h3>{ongoing[0].title}</h3>
            <div className="progress">
              <i style={{ width: percent(ongoing[0]) + "%" }} />
            </div>
          </div>
          <button className="primary" onClick={() => openCourse(ongoing[0])}>
            <Play size={16} />
            เรียนต่อ
          </button>
        </section>
      )}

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
          {companyCategories.map((c) => (
            <button
              className={category === c ? "selected" : ""}
              key={c}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="course-grid">
          {companyFiltered.map((c, index) => (
            <CourseCard
              key={c.id}
              course={c}
              percent={percent}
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
