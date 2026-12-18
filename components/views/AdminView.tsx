"use client";
import {
  useState,
  useMemo,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Plus,
  Trash2,
  BookOpen,
  Users,
  Layers,
  Clock,
  Pencil,
  Building2,
  Search,
  X,
} from "lucide-react";
import {
  type PublicUser,
  type PublicCourse,
  type Course,
  type CourseDraft,
  type UserReport,
  type Role,
  getRoleLabel,
  isAdminRole,
  normalizeCompanyCode,
  resolveCourseCompany,
  type Company,
  sortCoursesLatestFirst,
} from "../../lib/types";
import { useCompany } from "../../lib/company-context";
import CreateCourseModal from "../modals/CreateCourseModal";
import { getCourseCoverImage, isVideoMedia } from "../CourseCard";

export interface AdminViewProps {
  user: PublicUser;
  courses: PublicCourse[];
  adminCourses: Course[];
  users?: UserReport[];
  filteredUsers?: UserReport[];
  editor: CourseDraft | null;
  setEditor: Dispatch<SetStateAction<CourseDraft | null>>;
  emptyCourse: (company?: Company) => CourseDraft;
  busy: boolean;
  uploadingIndex: number | null;
  uploadStatus: string;
  uploadProgress?: number | null;
  uploadCoverImage?: (
    file: File,
  ) => Promise<{ ok: boolean; url: string; filename: string }>;
  saveCourse: (e: FormEvent<HTMLFormElement>) => void | Promise<void>;
  removeCourse: (c: Course) => void | Promise<void>;
  autoFillCourseTemplate: () => void;
  autoFillQuiz: () => void;
  duplicateLesson: (index: number) => void;
  handleSingleVideoUpload: (index: number, file: File) => void | Promise<void>;
  handleBatchVideoUpload: (files: FileList | File[]) => void | Promise<void>;
  detectVideoDuration: (fileOrUrl: File | string) => Promise<number>;
  showAddUser?: boolean;
  setShowAddUser?: (show: boolean) => void;
  newUserName?: string;
  setNewUserName?: (val: string) => void;
  newUserEmail?: string;
  setNewUserEmail?: (val: string) => void;
  newUserPassword?: string;
  setNewUserPassword?: (val: string) => void;
  newUserRole?: Role;
  setNewUserRole?: (role: Role) => void;
  handleAddUser?: (e: FormEvent<HTMLFormElement>) => void | Promise<void>;
  syncingUsers?: boolean;
  syncStatus?: string;
  handleSyncUsers?: () => void | Promise<void>;
  exportReport?: () => void;
  userSearchQuery?: string;
  setUserSearchQuery?: (q: string) => void;
  userRoleFilter?: "all" | Role;
  setUserRoleFilter?: (role: "all" | Role) => void;
  handleRoleChange?: (userId: string, newRole: Role) => void | Promise<void>;
  openCoursePermModal?: (u: UserReport) => void;
  handleDeleteUser?: (u: UserReport) => void | Promise<void>;
}

export default function AdminView({
  user,
  adminCourses,
  editor,
  setEditor,
  emptyCourse,
  busy,
  uploadingIndex,
  uploadStatus,
  uploadProgress,
  uploadCoverImage,
  saveCourse,
  removeCourse,
  autoFillCourseTemplate,
  autoFillQuiz,
  duplicateLesson,
  handleSingleVideoUpload,
  handleBatchVideoUpload,
  detectVideoDuration,
}: AdminViewProps) {
  const { activeCompany, companyInfo } = useCompany();
  const isAdmin = isAdminRole(user.role);

  const [courseSearchQuery, setCourseSearchQuery] = useState("");
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>(
    {},
  );

  const companyAdminCourses = useMemo(() => {
    const target = normalizeCompanyCode(activeCompany);
    const list = adminCourses.filter(
      (c) => normalizeCompanyCode(resolveCourseCompany(c)) === target,
    );
    return sortCoursesLatestFirst(list);
  }, [adminCourses, activeCompany]);

  // Manager only sees non-admin courses
  const visibleCourses = useMemo(
    () =>
      isAdmin
        ? companyAdminCourses
        : companyAdminCourses.filter((c) => c.targetRole !== "admin"),
    [isAdmin, companyAdminCourses],
  );

  // กรองรายการคอร์สตามคำค้นหาใน Course Toolbar
  const filteredCourses = useMemo(() => {
    const term = courseSearchQuery.trim().toLocaleLowerCase();
    if (!term) return visibleCourses;
    return visibleCourses.filter((c) =>
      `${c.title} ${c.category || ""} ${c.instructor || ""} ${c.description || ""}`
        .toLocaleLowerCase()
        .includes(term),
    );
  }, [visibleCourses, courseSearchQuery]);

  const totalLessonsCount = useMemo(
    () => visibleCourses.reduce((sum, c) => sum + (c.lessons?.length || 0), 0),
    [visibleCourses],
  );

  const totalDurationMinutes = useMemo(
    () => visibleCourses.reduce((sum, c) => sum + (Number(c.duration) || 0), 0),
    [visibleCourses],
  );

  // เมื่อเปิดหน้าสร้างหรือแก้ไขคอร์ส ให้แสดง 3-Step Tabbed Workspace เต็มพื้นที่ทันทีโดยไม่ต้องเลื่อนผ่าน Header รายการคอร์ส
  if (editor) {
    return (
      <CreateCourseModal
        editor={editor}
        setEditor={setEditor}
        isAdmin={isAdmin}
        busy={busy}
        uploadingIndex={uploadingIndex}
        uploadStatus={uploadStatus}
        uploadProgress={uploadProgress}
        uploadCoverImage={uploadCoverImage}
        saveCourse={saveCourse}
        autoFillCourseTemplate={autoFillCourseTemplate}
        autoFillQuiz={autoFillQuiz}
        duplicateLesson={duplicateLesson}
        handleSingleVideoUpload={handleSingleVideoUpload}
        handleBatchVideoUpload={handleBatchVideoUpload}
        detectVideoDuration={detectVideoDuration}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* =================================================================
          1. ส่วน Header และกลุ่มปุ่ม Action (Responsive Header)
         ================================================================= */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-gray-100 shadow-xs">
        <div className="min-w-0">
          <span className="inline-block text-[11px] font-bold tracking-wider uppercase text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full mb-1.5">
            {isAdmin
              ? `COURSE MANAGEMENT · ${companyInfo.shortName || activeCompany}`
              : `LEARNING MANAGEMENT · ${companyInfo.shortName || activeCompany}`}
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight m-0">
            จัดการหลักสูตรและสื่อการเรียนรู้
          </h1>
          <p className="text-sm text-gray-500 mt-1 mb-0">
            สร้างและแก้ไขหลักสูตรของ {companyInfo.shortName || activeCompany}{" "}
            อัปโหลดคลิปวิดีโอบทเรียน และตั้งค่าแบบทดสอบท้ายคอร์ส
          </p>
        </div>

        {/* กลุ่มปุ่ม 3 ปุ่ม: บนมือถือเรียง 2 คอลัมน์คู่กัน และปุ่มหลักเต็มความกว้าง */}
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
          <Link
            href="/admin/users"
            className="bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-emerald-300 hover:text-emerald-800 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium shadow-xs inline-flex items-center justify-center gap-1.5 transition-colors text-decoration-none"
          >
            <Users size={15} className="text-emerald-700 shrink-0" />
            <span className="truncate">จัดการรายชื่อผู้ใช้งาน</span>
          </Link>

          {isAdmin && (
            <Link
              href="/admin/companies"
              className="bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-emerald-300 hover:text-emerald-800 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium shadow-xs inline-flex items-center justify-center gap-1.5 transition-colors text-decoration-none"
            >
              <Building2 size={15} className="text-emerald-700 shrink-0" />
              <span className="truncate">จัดการบริษัท</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setEditor(emptyCourse(activeCompany))}
            className={`bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isAdmin ? "col-span-2 sm:col-span-1" : "col-span-1"
            }`}
          >
            <Plus size={17} />
            <span>สร้างคอร์สใหม่</span>
          </button>
        </div>
      </div>

      {/* =================================================================
          2. การ์ดสถิติ 3 ใบ (Compact Stat Cards)
         ================================================================= */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4 mt-5">
        {/* Card 1: จำนวนหลักสูตร */}
        <div className="p-3 sm:p-4 bg-white rounded-2xl border border-gray-100 shadow-xs flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <BookOpen size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs text-gray-500 truncate m-0">
              {isAdmin ? "หลักสูตรในบริษัทนี้" : "หลักสูตรที่เปิดสอน"}
            </p>
            <div className="text-lg sm:text-2xl font-bold text-gray-900 leading-tight mt-0.5">
              {visibleCourses.length}
              <span className="text-xs text-gray-500 font-normal ml-1">
                คอร์ส
              </span>
            </div>
          </div>
        </div>

        {/* Card 2: จำนวนบทเรียนรวม */}
        <div className="p-3 sm:p-4 bg-white rounded-2xl border border-gray-100 shadow-xs flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Layers size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs text-gray-500 truncate m-0">
              บทเรียนทั้งหมด
            </p>
            <div className="text-lg sm:text-2xl font-bold text-gray-900 leading-tight mt-0.5">
              {totalLessonsCount}
              <span className="text-xs text-gray-500 font-normal ml-1">
                บทเรียน
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: เวลารวมของหลักสูตร */}
        <div className="p-3 sm:p-4 bg-white rounded-2xl border border-gray-100 shadow-xs flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Clock size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs text-gray-500 truncate m-0">
              เวลารวมหลักสูตร
            </p>
            <div className="text-lg sm:text-2xl font-bold text-gray-900 leading-tight mt-0.5">
              {totalDurationMinutes}
              <span className="text-xs text-gray-500 font-normal ml-1">
                นาที
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* =================================================================
          3. รายการหลักสูตรทั้งหมด
         ================================================================= */}
      <section className="pt-1">
          {/* Course Toolbar: หัวข้อและช่องค้นหาในแถวเดียวกัน */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-6 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-gray-900 m-0">
                  รายการหลักสูตรทั้งหมด
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                  {filteredCourses.length}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-gray-500 mt-0.5 mb-0">
                คลิกปุ่มแก้ไขหลักสูตรเพื่อจัดการเนื้อหาบทเรียน วิดีโอ และแบบทดสอบ
              </p>
            </div>

            {/* ช่องค้นหาชื่อคอร์ส */}
            <div className="relative w-full sm:w-72">
              <Search
                size={16}
                className="text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="search"
                value={courseSearchQuery}
                onChange={(e) => setCourseSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อคอร์ส หรือหมวดหมู่..."
                aria-label="ค้นหาชื่อคอร์ส"
                className="w-full pl-9 pr-8 py-2 bg-white border border-gray-200 rounded-xl text-xs sm:text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15 shadow-2xs transition-all"
              />
              {courseSearchQuery && (
                <button
                  type="button"
                  onClick={() => setCourseSearchQuery("")}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 rounded-md cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* 4. การ์ดคอร์สเรียน (Course Cards Grid: 1 / 2 / 3 คอลัมน์ พร้อม aspect-video) */}
          {filteredCourses.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center shadow-2xs">
              <BookOpen size={34} className="text-gray-300 mx-auto mb-2" />
              <h3 className="text-base font-bold text-gray-800 m-0">
                ไม่พบหลักสูตรที่ตรงกับคำค้นหา
              </h3>
              <p className="text-xs text-gray-500 mt-1 mb-4">
                ลองเปลี่ยนคำค้นหา หรือกดปุ่มสร้างคอร์สใหม่เพื่อเพิ่มหลักสูตรในบริษัทนี้
              </p>
              {courseSearchQuery ? (
                <button
                  type="button"
                  onClick={() => setCourseSearchQuery("")}
                  className="px-4 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 cursor-pointer"
                >
                  แสดงหลักสูตรทั้งหมด
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditor(emptyCourse(activeCompany))}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={15} />
                  สร้างคอร์สใหม่
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {filteredCourses.map((c, index) => {
                const hasFailed = Boolean(failedThumbIds[c.id]);
                const isPriority = index <= 2;
                const coverSrc = getCourseCoverImage(c);

                return (
                  <article
                    key={c.id}
                    className="bg-white rounded-2xl border border-gray-100 shadow-xs hover:shadow-md hover:border-emerald-200 transition-all overflow-hidden flex flex-row sm:flex-col group"
                  >
                    {/* 1. ส่วนรูปภาพหน้าปก (Compact Thumbnail: w-28 บนมือถือ / sm:h-36 บน Desktop) */}
                    <div className="w-28 sm:w-full h-auto sm:h-36 shrink-0 relative bg-gray-100 overflow-hidden">
                      {hasFailed ? (
                        <div
                          className="w-full h-full min-h-[110px] flex flex-col items-center justify-center bg-gradient-to-br from-emerald-900 to-teal-900 text-white p-2 text-center"
                          aria-label={c.title}
                        >
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-white/15 mb-0.5">
                            {c.company || "AGE"}
                          </span>
                          <small className="text-[9px] text-emerald-100 truncate max-w-full">
                            {c.company === "ABM"
                              ? "ASIA BIOMASS"
                              : c.company === "AAG+"
                                ? "AGE AUTO GALLERY"
                                : "AGE GROUP"}
                          </small>
                        </div>
                      ) : isVideoMedia(coverSrc) ? (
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
                          priority={isPriority}
                          loading={isPriority ? undefined : "lazy"}
                          unoptimized={coverSrc.startsWith("http")}
                          sizes="(max-width: 640px) 120px, (max-width: 1024px) 50vw, 33vw"
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          onError={() =>
                            setFailedThumbIds((prev) => ({
                              ...prev,
                              [c.id]: true,
                            }))
                          }
                        />
                      )}

                      {/* ป้ายชื่อบริษัทมุมซ้ายบนของรูป */}
                      <span className="absolute top-2 left-2 bg-black/60 backdrop-blur-xs text-white text-[10px] font-semibold px-2 py-0.5 rounded-md">
                        {c.company || "AGE"}
                      </span>

                      {/* ป้ายสิทธิ์เป้าหมาย (ถ้ามี) */}
                      {c.targetRole && c.targetRole !== "all" && (
                        <span className="absolute bottom-2 left-2 sm:bottom-auto sm:top-2 sm:left-auto sm:right-2 px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-amber-400/95 text-slate-950 shadow-2xs">
                          {`เฉพาะ${getRoleLabel(c.targetRole)}`}
                        </span>
                      )}
                    </div>

                    {/* 2. ส่วนข้อมูลคอร์ส และ ปุ่มจัดการ (Content Area & Compact Action Bar) */}
                    <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between min-w-0">
                      <div>
                        {/* หมวดหมู่ */}
                        <span className="inline-block text-[10px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full w-fit">
                          {c.category}
                        </span>

                        {/* ชื่อหลักสูตร */}
                        <h3
                          className="text-sm sm:text-base font-bold text-gray-900 line-clamp-2 mt-1 leading-snug m-0 group-hover:text-emerald-800 transition-colors"
                          title={c.title}
                        >
                          {c.title}
                        </h3>

                        {/* ข้อมูลย่อย (บทเรียน / เวลา) */}
                        <div className="text-[11px] sm:text-xs text-gray-500 flex items-center gap-2 mt-1.5">
                          <span className="inline-flex items-center gap-1">
                            <Layers size={12} className="text-gray-400" />
                            {c.lessons.length} บทเรียน
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock size={12} className="text-gray-400" />
                            {c.duration} นาที
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                            เกณฑ์ผ่าน {c.passingScore ?? 70}%
                          </span>
                        </div>
                      </div>

                      {/* 3. ส่วนปุ่มจัดการ (Compact Action Bar) */}
                      <div className="flex items-center gap-2 mt-3 pt-2.5 border-t border-gray-100">
                        <button
                          type="button"
                          onClick={() => setEditor(structuredClone(c))}
                          className="flex-1 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-xs font-semibold py-1.5 px-3 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Pencil size={13} />
                          <span>แก้ไขหลักสูตร</span>
                        </button>

                        <button
                          type="button"
                          aria-label={"ลบ " + c.title}
                          title={"ลบหลักสูตร " + c.title}
                          disabled={busy}
                          onClick={() => removeCourse(c)}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0 cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
    </div>
  );
}
