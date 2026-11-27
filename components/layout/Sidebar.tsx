"use client";
import { useState, useEffect, useCallback, Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  Sparkles,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Building2,
  Users,
  BookOpen,
  BarChart3,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  type PublicUser,
  type CourseDraft,
  type View,
  getRoleLabel,
  normalizeCompanyCode,
  normalizeRole,
  resolveCourseCompany,
} from "../../lib/types";
import {
  PERMISSION_FLOW,
  VIEW_TO_PERMISSION,
  hasAnyAdminPermission,
  hasPermission,
  type PermissionKey,
} from "../../lib/permissions";
import { useCompany } from "../../lib/company-context";

export type NavItem = [View, LucideIcon, string];

export interface SidebarProps {
  user: PublicUser;
  view: View;
  nav: NavItem[];
  coursesCount?: number;
  courseCount?: number;
  editor: CourseDraft | null;
  mobile: boolean;
  setMobile: (open: boolean) => void;
  navigate: (v: View) => void;
  openCreateCourseModal?: () => void;
  onLogout: () => void | Promise<void>;
  openProfileModal?: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

// ตัวช่วยตรวจจับการเปลี่ยน searchParams เพื่อปิด Mobile Drawer อัตโนมัติ (หุ้มด้วย Suspense เพื่อรองรับ Next.js App Router)
function SearchParamsCloseWatcher({ onClose }: { onClose: () => void }) {
  const searchParams = useSearchParams();
  const queryKey = searchParams?.toString() ?? "";

  useEffect(() => {
    onClose();
  }, [queryKey, onClose]);

  return null;
}

export default function Sidebar({
  user,
  view,
  nav,
  coursesCount,
  courseCount,
  editor,
  mobile: isMobileSidebarOpen,
  setMobile: setIsMobileSidebarOpen,
  navigate,
  onLogout,
  openProfileModal,
  isCollapsed: propIsCollapsed,
  onToggleCollapse,
}: SidebarProps) {
  // แยก State ของ Desktop Collapse ออกจาก Mobile Drawer อย่างเด็ดขาด
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const isCollapsed =
    propIsCollapsed !== undefined ? propIsCollapsed : internalCollapsed;
  const toggleCollapse =
    onToggleCollapse || (() => setInternalCollapsed((prev) => !prev));

  const pathname = usePathname() || "/";
  const isInAdminRoute = pathname.startsWith("/admin") || view === "admin";
  const isCoursesRoute =
    pathname === "/admin/courses" ||
    pathname === "/admin" ||
    (pathname === "/" && view === "admin");
  const isCompaniesRoute = pathname.startsWith("/admin/companies");
  const isUsersRoute = pathname.startsWith("/admin/users");
  const isReportsRoute = pathname.startsWith("/admin/reports");
  const isPermissionsRoute = pathname.startsWith("/admin/permissions");

  // สร้างรายการเมนูย่อยของ "จัดการระบบ" ตามลำดับ PERMISSION_FLOW และกรองเฉพาะสิทธิ์ที่ปลดล็อกแล้ว
  const allAdminSubmenuItems: {
    permission: PermissionKey;
    href: string;
    label: string;
    Icon: LucideIcon;
    isActive: boolean;
  }[] = [
      {
        permission: "manage_courses",
        href: "/admin/courses",
        label: "จัดการหลักสูตร",
        Icon: BookOpen,
        isActive: isCoursesRoute,
      },
      {
        permission: "learner_reports",
        href: "/admin/reports",
        label: "รายงานผู้เรียน",
        Icon: BarChart3,
        isActive: isReportsRoute,
      },
      {
        permission: "manage_users",
        href: "/admin/users",
        label: "รายชื่อผู้ใช้งาน",
        Icon: Users,
        isActive: isUsersRoute,
      },
      {
        permission: "manage_companies",
        href: "/admin/companies",
        label: "จัดการบริษัท",
        Icon: Building2,
        isActive: isCompaniesRoute,
      },
      {
        permission: "manage_permissions",
        href: "/admin/permissions",
        label: "กำหนดสิทธิ์การใช้งาน",
        Icon: ShieldCheck,
        isActive: isPermissionsRoute,
      },
    ];
  const adminSubmenuItems = allAdminSubmenuItems.filter((item) =>
    hasPermission(user, item.permission),
  );

  // กรองและเรียงลำดับเมนูหลักตาม user.permissions และลำดับ PERMISSION_FLOW
  const flowOrderByView = new Map<View, number>(
    PERMISSION_FLOW.filter((item) => Boolean(item.viewKey)).map((item) => [
      item.viewKey as View,
      item.order,
    ]),
  );
  const visibleNav = nav
    .filter(([key]) => {
      if (key === "admin") {
        return hasAnyAdminPermission(user) && adminSubmenuItems.length > 0;
      }
      const permKey = VIEW_TO_PERMISSION[key];
      if (!permKey) return true;
      return hasPermission(user, permKey);
    })
    .sort(([a], [b]) => {
      if (a === "admin") return 1;
      if (b === "admin") return -1;
      return (flowOrderByView.get(a) ?? 99) - (flowOrderByView.get(b) ?? 99);
    });

  // State ควบคุมการกางเมนูย่อยของ "จัดการระบบ" (Submenu/Accordion)
  const [isAdminSubmenuOpen, setIsAdminSubmenuOpen] = useState(isInAdminRoute);

  const roleKey = normalizeRole(user.role);
  const {
    activeCompany,
    companyInfo,
    courseCount: contextCourseCount,
    setCourseCount: setContextCourseCount,
    refreshCourseCount,
  } = useCompany();
  const [logoFailed, setLogoFailed] = useState(false);

  const explicitPropCount =
    coursesCount !== undefined ? coursesCount : courseCount;

  // หากหน้าเพจส่งจำนวนคอร์สจริงมาให้ ให้ซิงก์เก็บลง Shared Context ด้วย
  useEffect(() => {
    if (typeof explicitPropCount === "number") {
      setContextCourseCount(explicitPropCount, activeCompany);
    }
  }, [explicitPropCount, activeCompany, setContextCourseCount]);

  // หาก Sidebar ไม่ได้รับ prop coursesCount/courseCount ให้ดึงจำนวนคอร์สจริงจาก /api/courses?company=<activeCompany>
  const assignedSig = Array.isArray(user.assignedCourses)
    ? user.assignedCourses.join(",")
    : "";
  const allowedCompSig = Array.isArray(user.allowedCompanies)
    ? user.allowedCompanies.join(",")
    : "";
  useEffect(() => {
    if (explicitPropCount !== undefined) return;
    const targetComp = normalizeCompanyCode(activeCompany) || "AGE";
    void refreshCourseCount(targetComp);
  }, [
    explicitPropCount,
    activeCompany,
    user.id,
    user.role,
    assignedSig,
    allowedCompSig,
    refreshCourseCount,
  ]);

  const displayCoursesCount =
    explicitPropCount !== undefined
      ? explicitPropCount
      : (contextCourseCount ?? 0);

  const closeMobileDrawer = useCallback(() => {
    setIsMobileSidebarOpen(false);
  }, [setIsMobileSidebarOpen]);

  useEffect(() => {
    setLogoFailed(false);
  }, [activeCompany]);

  // ปิด Mobile Sidebar Drawer อัตโนมัติเมื่อเปลี่ยนหน้า, เปลี่ยนแท็บ หรือเปลี่ยนบริษัท
  useEffect(() => {
    closeMobileDrawer();
  }, [pathname, view, activeCompany, closeMobileDrawer]);

  // ป้องกันการเลื่อนพื้นหลังและรองรับกด Esc เพื่อปิดเมื่อ Mobile Drawer เปิดอยู่
  useEffect(() => {
    if (!isMobileSidebarOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMobileDrawer();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMobileSidebarOpen, closeMobileDrawer]);

  // หากอยู่ในหน้า /admin/* หรือ view === "admin" ให้กางเมนูย่อยอัตโนมัติ
  useEffect(() => {
    if (isInAdminRoute) {
      setIsAdminSubmenuOpen(true);
    }
  }, [isInAdminRoute]);

  // เรนเดอร์เนื้อหาภายใน Sidebar (รองรับทั้งโหมด Desktop และโหมด Mobile Drawer ที่ไม่ย่อ)
  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const collapsed = isMobileDrawer ? false : isCollapsed;
    const logoSrc = (companyInfo.logoPath || "").trim();
    const hasValidLogo = Boolean(logoSrc) && !logoFailed;
    const companyInitials = (
      companyInfo.badge ||
      activeCompany ||
      companyInfo.shortName ||
      companyInfo.name ||
      "CO"
    )
      .trim()
      .slice(0, 2)
      .toUpperCase();

    return (
      <>
        {/* Header: โลโก้ และ ปุ่มย่อ/ขยาย (Desktop) หรือปุ่มปิด X (Mobile Drawer) */}
        <div className="sidebar-header flex items-center justify-between mb-2">
          <a
            className={`brand flex items-center ${collapsed ? "justify-center w-full" : "gap-3 min-w-0"
              }`}
            href="/"
            onClick={closeMobileDrawer}
            title={companyInfo.name}
          >
            {hasValidLogo ? (
              <div className="brand-logo-wrap w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white border border-slate-200/90 p-1 flex items-center justify-center flex-shrink-0 shadow-xs">
                <Image
                  key={logoSrc}
                  src={logoSrc}
                  alt={companyInfo.name}
                  width={38}
                  height={38}
                  unoptimized={
                    logoSrc.startsWith("data:") || logoSrc.startsWith("http")
                  }
                  className="w-full h-full object-contain"
                  priority
                  onError={() => setLogoFailed(true)}
                />
              </div>
            ) : (
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-sm flex items-center justify-center shrink-0">
                {companyInitials}
              </div>
            )}
            {!collapsed && (
              <span className="brand-copy min-w-0 transition-opacity duration-200">
                <span className="brand-title truncate block font-bold text-slate-900">
                  {companyInfo.shortName}
                </span>
                <small className="truncate block text-slate-400">
                  {companyInfo.headerSubtitle}
                </small>
              </span>
            )}
          </a>

          {/* ปุ่มปิด X สำหรับ Mobile Drawer */}
          {isMobileDrawer ? (
            <button
              type="button"
              onClick={closeMobileDrawer}
              title="ปิดแถบเมนู"
              aria-label="ปิดแถบเมนู"
              className="flex items-center justify-center w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer flex-shrink-0 ml-1"
            >
              <X size={18} />
            </button>
          ) : (
            !collapsed && (
              <button
                type="button"
                onClick={toggleCollapse}
                title="ย่อแถบเมนู (Collapse Sidebar)"
                aria-label="ย่อแถบเมนู"
                className="hidden lg:flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer flex-shrink-0 ml-1"
              >
                <ChevronLeft size={18} />
              </button>
            )
          )}
        </div>

        {/* ปุ่ม Toggle ขยาย Sidebar สำหรับจอ Desktop (เมื่อย่ออยู่) */}
        {!isMobileDrawer && collapsed && (
          <div className="hidden lg:flex justify-center mb-3">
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

        {/* Workspace Tag & Caption (ซ่อนเมื่อย่อบน Desktop) */}
        {!collapsed && (
          <>
            <div className="workspace-tag">
              <span />
              พื้นที่เรียนรู้ {companyInfo.shortName}
            </div>
            <p className="nav-caption">YOUR LEARNING SPACE</p>
          </>
        )}

        {/* เมนูนำทาง (Nav Items — กรองและเรียงตาม user.permissions & PERMISSION_FLOW) */}
        <nav className="space-y-1.5">
          {visibleNav.map(([key, Icon, title]) => {
            const isActive =
              key === "admin"
                ? isInAdminRoute
                : !pathname.startsWith("/admin") && view === key && !editor;

            // เมนู "จัดการระบบ" แบบ Submenu / Accordion
            if (key === "admin") {
              const firstAdminHref =
                adminSubmenuItems[0]?.href || "/admin/courses";
              return (
                <div key={key} className="space-y-1 relative group">
                  <button
                    type="button"
                    onClick={() => {
                      if (collapsed) {
                        closeMobileDrawer();
                        window.location.href = firstAdminHref;
                      } else {
                        setIsAdminSubmenuOpen((prev) => !prev);
                      }
                    }}
                    className={`relative flex items-center justify-between rounded-xl transition min-w-0 w-full overflow-hidden ${isActive ? "active" : ""
                      } ${collapsed
                        ? "justify-center px-0 py-2.5"
                        : "px-3 py-2.5 text-left cursor-pointer"
                      }`}
                    aria-expanded={isAdminSubmenuOpen}
                    title={title}
                  >
                    <div
                      className={`flex items-center min-w-0 flex-1 ${collapsed ? "justify-center" : "gap-2.5"
                        }`}
                    >
                      <SlidersHorizontal size={18} className="shrink-0" />
                      {!collapsed && (
                        <span className="truncate text-sm font-medium min-w-0 flex-1">
                          {title}
                        </span>
                      )}
                    </div>

                    {!collapsed && (
                      <ChevronDown
                        size={15}
                        className={`text-slate-400 transition-transform duration-300 ease-in-out shrink-0 ml-1.5 ${isAdminSubmenuOpen ? "rotate-180 text-emerald-700" : ""
                          }`}
                      />
                    )}
                  </button>

                  {/* Floating Dropdown เมื่อ Desktop Sidebar ถูกย่อ */}
                  {!isMobileDrawer && collapsed && (
                    <div className="absolute left-full top-0 ml-3 hidden group-hover:block z-[80] pointer-events-auto">
                      <div className="bg-white rounded-2xl shadow-xl border border-slate-100 p-2 w-56 text-left animate-in fade-in zoom-in-95 duration-150">
                        <div className="px-2.5 py-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 mb-1">
                          {title}
                        </div>
                        {adminSubmenuItems.map((sub) => {
                          const SubIcon = sub.Icon;
                          return (
                            <Link
                              key={sub.permission}
                              href={sub.href}
                              onClick={closeMobileDrawer}
                              className={`w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-xl transition text-decoration-none ${sub.isActive
                                ? "text-emerald-800 bg-emerald-50 font-bold"
                                : "text-slate-700 hover:text-emerald-800 hover:bg-emerald-50"
                                }`}
                            >
                              <SubIcon
                                size={14}
                                className="text-emerald-600 shrink-0"
                              />
                              <span className="truncate">{sub.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* เมนูย่อยเมื่อเปิดกางออก */}
                  {!collapsed && (
                    <div
                      className={`overflow-hidden transition-all duration-300 ease-in-out ${isAdminSubmenuOpen
                        ? "max-h-80 opacity-100 mt-1"
                        : "max-h-0 opacity-0 pointer-events-none"
                        }`}
                    >
                      <div className="space-y-0.5 pl-2.5 mt-0.5 relative before:absolute before:left-3.5 before:top-1.5 before:bottom-1.5 before:w-px before:bg-slate-200">
                        {adminSubmenuItems.map((sub) => {
                          const SubIcon = sub.Icon;
                          return (
                            <Link
                              key={sub.permission}
                              href={sub.href}
                              onClick={closeMobileDrawer}
                              className={`w-full flex items-center gap-2 pl-3.5 pr-1.5 py-1.5 text-xs font-medium rounded-xl transition text-left cursor-pointer group min-w-0 overflow-hidden text-decoration-none ${sub.isActive
                                ? "text-emerald-800 bg-emerald-50/80 font-bold"
                                : "text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/70"
                                }`}
                              title={sub.label}
                            >
                              <SubIcon
                                size={14}
                                className={`shrink-0 ${sub.isActive
                                  ? "text-emerald-700"
                                  : "text-slate-400 group-hover:text-emerald-600"
                                  }`}
                              />
                              <span className="truncate min-w-0 flex-1">
                                {sub.label}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            // เมนูปกติทั่วไป (Dashboard, Catalog, My Courses, Certificates)
            return (
              <button
                key={key}
                type="button"
                className={`group relative flex items-center justify-between rounded-xl transition min-w-0 w-full overflow-hidden ${isActive ? "active" : ""
                  } ${collapsed ? "justify-center px-0 py-2.5" : "px-3 py-2.5"
                  }`}
                onClick={() => {
                  closeMobileDrawer();
                  if (pathname.startsWith("/admin")) {
                    window.location.href =
                      key === "dashboard" ? "/" : `/?view=${key}`;
                  } else {
                    navigate(key);
                  }
                }}
              >
                <div
                  className={`flex items-center min-w-0 flex-1 ${collapsed ? "justify-center" : "gap-2.5"
                    }`}
                >
                  <Icon size={18} className="shrink-0" />
                  {!collapsed && (
                    <span className="truncate text-sm font-medium min-w-0 flex-1 text-left">
                      {title}
                    </span>
                  )}
                </div>

                {!collapsed && key === "catalog" && (
                  <span className="nav-count ml-auto shrink-0 mr-0.5 text-xs px-2 py-0.5 rounded-full font-bold">
                    {displayCoursesCount}
                  </span>
                )}

                {!isMobileDrawer && collapsed && (
                  <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-xl whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-200 z-[70] translate-x-1 group-hover:translate-x-0 flex items-center gap-1.5">
                    <span>{title}</span>
                    {key === "catalog" && (
                      <span className="bg-emerald-800 text-emerald-100 text-[10px] px-1.5 py-0.2 rounded-full font-normal">
                        {displayCoursesCount}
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
          {!collapsed && (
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
            className={`flex items-center ${collapsed
              ? "flex-col gap-2 py-3 border-t border-slate-100"
              : "gap-1 w-full"
              }`}
          >
            <button
              type="button"
              className={`group relative profile text-left flex items-center ${collapsed ? "justify-center p-1 w-full" : "flex-1 min-w-0"
                }`}
              onClick={() => {
                closeMobileDrawer();
                if (openProfileModal) {
                  openProfileModal();
                } else {
                  navigate("profile");
                }
              }}
              title="ดูโปรไฟล์และตั้งค่าบัญชี"
            >
              <span className={"avatar role-" + roleKey + " flex-shrink-0"}>
                {user.name.charAt(0).toUpperCase()}
              </span>
              {!collapsed && (
                <span className="profile-info min-w-0 ml-2 truncate">
                  <b className="truncate block">{user.name}</b>
                  <small className={"role-pill " + roleKey}>
                    {getRoleLabel(user.role)}
                  </small>
                </span>
              )}

              {!isMobileDrawer && collapsed && (
                <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-xl whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-200 z-[70] translate-x-1 group-hover:translate-x-0">
                  {user.name} ({getRoleLabel(user.role)})
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                closeMobileDrawer();
                void onLogout();
              }}
              title="ออกจากระบบ"
              className={`group relative p-2 text-slate-400 hover:text-red-600 transition cursor-pointer rounded-xl hover:bg-slate-100 flex-shrink-0 ${collapsed ? "w-9 h-9 flex items-center justify-center" : ""
                }`}
            >
              <LogOut size={17} />
              {!isMobileDrawer && collapsed && (
                <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-xl whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-200 z-[70] translate-x-1 group-hover:translate-x-0">
                  ออกจากระบบ
                </div>
              )}
            </button>
          </div>
        </div>
      </>
    );
  };

  return (
    <>
      <Suspense fallback={null}>
        <SearchParamsCloseWatcher onClose={closeMobileDrawer} />
      </Suspense>

      {/* =================================================================
          1. Desktop Sidebar: แสดงอัตโนมัติบนจอใหญ่เท่านั้น (hidden lg:flex)
             ไม่พึ่ง State ของ Mobile Drawer
         ================================================================= */}
      <aside
        aria-label="แถบเมนูหลัก"
        className={`sidebar hidden lg:flex overflow-x-hidden ${isCollapsed ? "collapsed lg:w-20" : "lg:w-64"
          } transition-all duration-300 ease-in-out`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* =================================================================
          2. Mobile Sidebar Drawer: แสดงเฉพาะบนจอเล็ก (lg:hidden)
             และเฉพาะเมื่อ isMobileSidebarOpen === true เท่านั้น
         ================================================================= */}
      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 z-[70] lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="เมนูนำทางบนมือถือ"
        >
          {/* Backdrop สีดำจางๆ กดแล้วปิดทันที */}
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] animate-in fade-in duration-150"
            onClick={closeMobileDrawer}
            aria-hidden="true"
          />

          {/* ตัวแผง Mobile Drawer สไลด์จากด้านซ้าย */}
          <aside className="sidebar flex fixed inset-y-0 left-0 z-[75] w-72 max-w-[85vw] bg-white border-r border-slate-200/80 shadow-2xl overflow-y-auto overflow-x-hidden animate-in slide-in-from-left duration-200">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
