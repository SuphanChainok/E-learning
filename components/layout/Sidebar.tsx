"use client";
import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  Plus,
  Sparkles,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Building2,
  Users,
  BookOpen,
  BarChart3,
} from "lucide-react";
import {
  type PublicUser,
  type CourseDraft,
  type View,
  canManageCourses,
  getRoleLabel,
  normalizeRole,
} from "../../lib/types";
import { useCompany } from "../../lib/company-context";

export type NavItem = [View, LucideIcon, string];

export interface SidebarProps {
  user: PublicUser;
  view: View;
  nav: NavItem[];
  coursesCount: number;
  editor: CourseDraft | null;
  mobile: boolean;
  setMobile: (open: boolean) => void;
  navigate: (v: View) => void;
  openCreateCourseModal: () => void;
  onLogout: () => void | Promise<void>;
  openProfileModal?: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export default function Sidebar({
  user,
  view,
  nav,
  coursesCount,
  editor,
  mobile,
  setMobile,
  navigate,
  openCreateCourseModal,
  onLogout,
  openProfileModal,
  isCollapsed: propIsCollapsed,
  onToggleCollapse,
}: SidebarProps) {
  // รองรับทั้งแบบ Controlled (ส่งจาก Parent Layout) และ Uncontrolled
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const isCollapsed = propIsCollapsed !== undefined ? propIsCollapsed : internalCollapsed;
  const toggleCollapse = onToggleCollapse || (() => setInternalCollapsed((prev) => !prev));

  const pathname = usePathname() || "/";
  const isInAdminRoute = pathname.startsWith("/admin") || view === "admin";
  const isCoursesRoute =
    pathname === "/admin/courses" ||
    pathname === "/admin" ||
    (pathname === "/" && view === "admin");
  const isCompaniesRoute = pathname.startsWith("/admin/companies");
  const isUsersRoute = pathname.startsWith("/admin/users");
  const isReportsRoute = pathname.startsWith("/admin/reports");

  // State ควบคุมการกางเมนูย่อยของ "จัดการระบบ" (Submenu/Accordion)
  const [isAdminSubmenuOpen, setIsAdminSubmenuOpen] = useState(isInAdminRoute);

  const roleKey = normalizeRole(user.role);
  const { activeCompany, companyInfo } = useCompany();
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [activeCompany]);

  // หากอยู่ในหน้า /admin/* หรือ view === "admin" ให้กางเมนูย่อยอัตโนมัติ
  useEffect(() => {
    if (isInAdminRoute) {
      setIsAdminSubmenuOpen(true);
    }
  }, [isInAdminRoute]);

  return (
    <>
      <aside
        className={`sidebar ${mobile ? "opened" : ""} ${
          isCollapsed ? "collapsed md:w-20" : "md:w-64"
        } transition-all duration-300 ease-in-out`}
      >
        {/* Header: โลโก้ และ ปุ่ม Toggle ย่อ/ขยาย */}
        <div className="sidebar-header flex items-center justify-between mb-2">
          <a
            className={`brand flex items-center ${isCollapsed ? "justify-center w-full" : "gap-3 min-w-0"}`}
            href="/"
            title={companyInfo.name}
          >
            {!logoFailed ? (
              <div className="brand-logo-wrap w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white border border-slate-200/90 p-1 flex items-center justify-center flex-shrink-0 shadow-xs">
                <Image
                  key={companyInfo.logoPath}
                  src={companyInfo.logoPath}
                  alt={companyInfo.name}
                  width={38}
                  height={38}
                  className="w-full h-full object-contain"
                  priority
                  onError={() => setLogoFailed(true)}
                />
              </div>
            ) : (
              <span className={`brand-badge badge-${activeCompany.toLowerCase().replace("+", "-plus")}`}>
                {companyInfo.badge}
              </span>
            )}
            {!isCollapsed && (
              <span className="brand-copy min-w-0 transition-opacity duration-200">
                <span className="brand-title truncate block font-bold text-slate-900">
                  {companyInfo.shortName}
                </span>
                <small className="truncate block text-slate-400">{companyInfo.headerSubtitle}</small>
              </span>
            )}
          </a>

          {/* ปุ่ม Toggle ย่อ Sidebar สำหรับจอ Desktop (เมื่อขยายอยู่) */}
          {!isCollapsed && (
            <button
              type="button"
              onClick={toggleCollapse}
              title="ย่อแถบเมนู (Collapse Sidebar)"
              aria-label="ย่อแถบเมนู"
              className="hidden md:flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer flex-shrink-0 ml-1"
            >
              <ChevronLeft size={18} />
            </button>
          )}
        </div>

        {/* ปุ่ม Toggle ขยาย Sidebar สำหรับจอ Desktop (เมื่อย่ออยู่) */}
        {isCollapsed && (
          <div className="hidden md:flex justify-center mb-3">
            <button
              type="button"
              onClick={toggleCollapse}
              title="ขยายแถบเมนู (Expand Sidebar)"
              aria-label="ขยายแถบเมนู"
              className="flex items-center justify-center w-8 h-8 rounded-xl text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 transition cursor-pointer border border-transparent hover:border-emerald-200"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}

        {/* Workspace Tag & Caption (ซ่อนเมื่อย่อ) */}
        {!isCollapsed && (
          <>
            <div className="workspace-tag">
              <span />
              พื้นที่เรียนรู้ {companyInfo.shortName}
            </div>
            <p className="nav-caption">YOUR LEARNING SPACE</p>
          </>
        )}

        {/* เมนูนำทาง (Nav Items) */}
        <nav className="space-y-1.5">
          {nav.map(([key, Icon, title]) => {
            const isActive =
              key === "admin"
                ? isInAdminRoute
                : !pathname.startsWith("/admin") && view === key && !editor;

            // ========================================================
            // กรณีเป็นเมนู "จัดการระบบ" (key === "admin") -> แสดงแบบ Submenu / Accordion
            // ========================================================
            if (key === "admin") {
              return (
                <div key={key} className="space-y-1 relative group">
                  {/* ปุ่มเมนูหลัก "จัดการระบบ" (Parent Menu) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isCollapsed) {
                        window.location.href = "/admin/courses";
                        setMobile(false);
                      } else {
                        setIsAdminSubmenuOpen((prev) => !prev);
                      }
                    }}
                    className={`relative flex items-center justify-between rounded-xl transition min-w-0 w-full overflow-hidden ${
                      isActive ? "active" : ""
                    } ${isCollapsed ? "justify-center px-0 py-2.5" : "px-3 py-2.5 text-left cursor-pointer"}`}
                    aria-expanded={isAdminSubmenuOpen}
                    title={title}
                  >
                    <div className={`flex items-center min-w-0 flex-1 ${isCollapsed ? "justify-center" : "gap-2.5"}`}>
                      <Icon size={18} className="shrink-0" />
                      {!isCollapsed && (
                        <span className="truncate text-sm font-medium min-w-0 flex-1">{title}</span>
                      )}
                    </div>

                    {/* ลูกศรชี้ลง หมุน 180 องศาเมื่อเปิด (Chevron Down) */}
                    {!isCollapsed && (
                      <ChevronDown
                        size={15}
                        className={`text-slate-400 transition-transform duration-300 ease-in-out shrink-0 ml-1.5 ${
                          isAdminSubmenuOpen ? "rotate-180 text-emerald-700" : ""
                        }`}
                      />
                    )}
                  </button>

                  {/* Floating Dropdown / Tooltip เมื่อ Sidebar ถูกย่อ (Collapsed) */}
                  {isCollapsed && (
                    <div className="absolute left-full top-0 ml-3 hidden group-hover:block z-[80] pointer-events-auto">
                      <div className="bg-white rounded-2xl shadow-xl border border-slate-100 p-2 w-52 text-left animate-in fade-in zoom-in-95 duration-150">
                        <div className="px-2.5 py-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 mb-1">
                          {title}
                        </div>
                        <Link
                          href="/admin/courses"
                          onClick={() => setMobile(false)}
                          className={`w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-xl transition text-decoration-none ${
                            isCoursesRoute
                              ? "text-emerald-800 bg-emerald-50 font-bold"
                              : "text-slate-700 hover:text-emerald-800 hover:bg-emerald-50"
                          }`}
                        >
                          <BookOpen size={14} className="text-emerald-600 shrink-0" />
                          <span className="truncate">จัดการหลักสูตร</span>
                        </Link>
                        <Link
                          href="/admin/companies"
                          onClick={() => setMobile(false)}
                          className={`w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-xl transition text-decoration-none ${
                            isCompaniesRoute
                              ? "text-emerald-800 bg-emerald-50 font-bold"
                              : "text-slate-700 hover:text-emerald-800 hover:bg-emerald-50"
                          }`}
                        >
                          <Building2 size={14} className="text-emerald-600 shrink-0" />
                          <span className="truncate">จัดการบริษัท</span>
                        </Link>
                        <Link
                          href="/admin/users"
                          onClick={() => setMobile(false)}
                          className={`w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-xl transition text-decoration-none ${
                            isUsersRoute
                              ? "text-emerald-800 bg-emerald-50 font-bold"
                              : "text-slate-700 hover:text-emerald-800 hover:bg-emerald-50"
                          }`}
                        >
                          <Users size={14} className="text-emerald-600 shrink-0" />
                          <span className="truncate">รายชื่อผู้ใช้งาน</span>
                        </Link>
                        <Link
                          href="/admin/reports"
                          onClick={() => setMobile(false)}
                          className={`w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-xl transition text-decoration-none ${
                            isReportsRoute
                              ? "text-emerald-800 bg-emerald-50 font-bold"
                              : "text-slate-700 hover:text-emerald-800 hover:bg-emerald-50"
                          }`}
                        >
                          <BarChart3 size={14} className="text-emerald-600 shrink-0" />
                          <span className="truncate">รายงานผู้เรียน</span>
                        </Link>
                      </div>
                    </div>
                  )}

                  {/* เมนูย่อย (Child Submenus) เมื่อเปิดกางออกในโหมดขยายปกติ */}
                  {!isCollapsed && (
                    <div
                      className={`overflow-hidden transition-all duration-300 ease-in-out ${
                        isAdminSubmenuOpen
                          ? "max-h-72 opacity-100 mt-1"
                          : "max-h-0 opacity-0 pointer-events-none"
                      }`}
                    >
                      <div className="space-y-0.5 pl-2.5 mt-0.5 relative before:absolute before:left-3.5 before:top-1.5 before:bottom-1.5 before:w-px before:bg-slate-200">
                        {/* เมนูย่อย 1: จัดการหลักสูตร / เพิ่มคอร์สใหม่ (/admin/courses) */}
                        <Link
                          href="/admin/courses"
                          onClick={() => setMobile(false)}
                          className={`w-full flex items-center gap-2 pl-3.5 pr-1.5 py-1.5 text-xs font-medium rounded-xl transition text-left cursor-pointer group min-w-0 overflow-hidden text-decoration-none ${
                            isCoursesRoute
                              ? "text-emerald-800 bg-emerald-50/80 font-bold"
                              : "text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/70"
                          }`}
                          title="จัดการหลักสูตร"
                        >
                          <BookOpen
                            size={14}
                            className={`shrink-0 ${
                              isCoursesRoute
                                ? "text-emerald-700"
                                : "text-slate-400 group-hover:text-emerald-600"
                            }`}
                          />
                          <span className="truncate min-w-0 flex-1">จัดการหลักสูตร</span>
                        </Link>

                        {/* เมนูย่อย 2: จัดการบริษัท (/admin/companies) */}
                        <Link
                          href="/admin/companies"
                          onClick={() => setMobile(false)}
                          className={`w-full flex items-center gap-2 pl-3.5 pr-1.5 py-1.5 text-xs font-medium rounded-xl transition text-left cursor-pointer group min-w-0 overflow-hidden text-decoration-none ${
                            isCompaniesRoute
                              ? "text-emerald-800 bg-emerald-50/80 font-bold"
                              : "text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/70"
                          }`}
                          title="จัดการบริษัท"
                        >
                          <Building2
                            size={14}
                            className={`shrink-0 ${
                              isCompaniesRoute
                                ? "text-emerald-700"
                                : "text-slate-400 group-hover:text-emerald-600"
                            }`}
                          />
                          <span className="truncate min-w-0 flex-1">จัดการบริษัท</span>
                        </Link>

                        {/* เมนูย่อย 3: รายชื่อผู้ใช้งาน (/admin/users) */}
                        <Link
                          href="/admin/users"
                          onClick={() => setMobile(false)}
                          className={`w-full flex items-center gap-2 pl-3.5 pr-1.5 py-1.5 text-xs font-medium rounded-xl transition text-left cursor-pointer group min-w-0 overflow-hidden text-decoration-none ${
                            isUsersRoute
                              ? "text-emerald-800 bg-emerald-50/80 font-bold"
                              : "text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/70"
                          }`}
                          title="รายชื่อผู้ใช้งาน"
                        >
                          <Users
                            size={14}
                            className={`shrink-0 ${
                              isUsersRoute
                                ? "text-emerald-700"
                                : "text-slate-400 group-hover:text-emerald-600"
                            }`}
                          />
                          <span className="truncate min-w-0 flex-1">รายชื่อผู้ใช้งาน</span>
                        </Link>

                        {/* เมนูย่อย 4: รายงานผู้เรียน (/admin/reports) */}
                        <Link
                          href="/admin/reports"
                          onClick={() => setMobile(false)}
                          className={`w-full flex items-center gap-2 pl-3.5 pr-1.5 py-1.5 text-xs font-medium rounded-xl transition text-left cursor-pointer group min-w-0 overflow-hidden text-decoration-none ${
                            isReportsRoute
                              ? "text-emerald-800 bg-emerald-50/80 font-bold"
                              : "text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/70"
                          }`}
                          title="รายงานผู้เรียน"
                        >
                          <BarChart3
                            size={14}
                            className={`shrink-0 ${
                              isReportsRoute
                                ? "text-emerald-700"
                                : "text-slate-400 group-hover:text-emerald-600"
                            }`}
                          />
                          <span className="truncate min-w-0 flex-1">รายงานผู้เรียน</span>
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            // ========================================================
            // เมนูปกติทั่วไป (Dashboard, Catalog, My Courses, Certificates)
            // ========================================================
            return (
              <button
                key={key}
                className={`group relative flex items-center justify-between rounded-xl transition min-w-0 w-full overflow-hidden ${
                  isActive ? "active" : ""
                } ${isCollapsed ? "justify-center px-0 py-2.5" : "px-3 py-2.5"}`}
                onClick={() => {
                  if (pathname.startsWith("/admin")) {
                    window.location.href = key === "dashboard" ? "/" : `/?view=${key}`;
                  } else {
                    navigate(key);
                  }
                  setMobile(false);
                }}
              >
                <div className={`flex items-center min-w-0 flex-1 ${isCollapsed ? "justify-center" : "gap-2.5"}`}>
                  <Icon size={18} className="shrink-0" />
                  {!isCollapsed && (
                    <span className="truncate text-sm font-medium min-w-0 flex-1 text-left">
                      {title}
                    </span>
                  )}
                </div>

                {!isCollapsed && key === "catalog" && (
                  <span className="nav-count ml-auto shrink-0 mr-0.5 text-xs px-2 py-0.5 rounded-full font-bold">
                    {coursesCount}
                  </span>
                )}

                {/* Tooltip เมื่อเอาเมาส์ชี้ในโหมดย่อ */}
                {isCollapsed && (
                  <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-xl whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-200 z-[70] translate-x-1 group-hover:translate-x-0 flex items-center gap-1.5">
                    <span>{title}</span>
                    {key === "catalog" && (
                      <span className="bg-emerald-800 text-emerald-100 text-[10px] px-1.5 py-0.2 rounded-full font-normal">
                        {coursesCount}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        {/* ส่วนท้าย Sidebar */}
        <div className="sidebar-bottom mt-auto">
          {/* ซ่อนการ์ด Growth Note ทั้งหมดเมื่อย่อ */}
          {!isCollapsed && (
            <div className="growth-note">
              <Sparkles size={22} />
              <b>เก่งขึ้นอีกนิด ในทุกวัน</b>
              <p>
                ทุกการเรียนรู้ คืออีกก้าว
                <br />
                ของการเติบโตไปกับ AGE Group
              </p>
              <span>AGE GROUP ACADEMY ↗</span>
            </div>
          )}

          {/* แถบโปรไฟล์ผู้ใช้งาน และ ปุ่ม Logout */}
          <div
            className={`flex items-center ${
              isCollapsed ? "flex-col gap-2 py-3 border-t border-slate-100" : "gap-1 w-full"
            }`}
          >
            <button
              type="button"
              className={`group relative profile text-left flex items-center ${
                isCollapsed ? "justify-center p-1 w-full" : "flex-1 min-w-0"
              }`}
              onClick={() => {
                if (openProfileModal) {
                  openProfileModal();
                  setMobile(false);
                } else {
                  navigate("profile");
                }
              }}
              title="ดูโปรไฟล์และตั้งค่าบัญชี"
            >
              <span className={"avatar role-" + roleKey + " flex-shrink-0"}>
                {user.name.charAt(0).toUpperCase()}
              </span>
              {!isCollapsed && (
                <span className="profile-info min-w-0 ml-2 truncate">
                  <b className="truncate block">{user.name}</b>
                  <small className={"role-pill " + roleKey}>
                    {getRoleLabel(user.role)}
                  </small>
                </span>
              )}

              {/* Tooltip โปรไฟล์ */}
              {isCollapsed && (
                <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-xl whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-200 z-[70] translate-x-1 group-hover:translate-x-0">
                  {user.name} ({getRoleLabel(user.role)})
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={onLogout}
              title="ออกจากระบบ"
              className={`group relative p-2 text-slate-400 hover:text-red-600 transition cursor-pointer rounded-xl hover:bg-slate-100 flex-shrink-0 ${
                isCollapsed ? "w-9 h-9 flex items-center justify-center" : ""
              }`}
            >
              <LogOut size={17} />
              {isCollapsed && (
                <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-xl whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-200 z-[70] translate-x-1 group-hover:translate-x-0">
                  ออกจากระบบ
                </div>
              )}
            </button>
          </div>
        </div>
      </aside>

      {mobile && (
        <button
          className="scrim"
          aria-label="ปิดเมนู"
          onClick={() => setMobile(false)}
        />
      )}
    </>
  );
}
