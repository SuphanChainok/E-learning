"use client";
import { useState, useRef, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Menu,
  Check,
  Building2,
  Lock,
  Settings,
  BookOpen,
  GitBranch,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  Search,
  X,
  AlertCircle,
  ArrowRight,
  User as UserIcon,
  LogOut,
} from "lucide-react";
import {
  type PublicUser,
  type PublicCourse,
  type View,
  COMPANIES_INFO,
  getRoleLabel,
  normalizeRole,
  normalizeCompanyCode,
  isAdminRole,
} from "../../lib/types";
import { isSuperAdminRole } from "../../lib/permissions";
import { useCompany } from "../../lib/company-context";
import type { NavItem } from "./Sidebar";
import NotificationMenu from "./NotificationMenu";
import ManualModal from "../modals/ManualModal";
import RoleFlowModal from "../modals/RoleFlowModal";
import PermissionsFlowModal from "../modals/PermissionsFlowModal";
import UserAvatar from "../common/UserAvatar";

export interface DynamicCompanyItem {
  id: string;
  name: string;
  shortName?: string;
  badge?: string;
  desc?: string;
  description?: string;
  logo?: string;
  logoUrl?: string;
  banner?: string;
  bannerUrl?: string;
  themeColor?: string;
}

export interface NavbarProps {
  user: PublicUser;
  view: View;
  nav: NavItem[];
  selected: PublicCourse | null;
  mobile: boolean;
  setMobile: (open: boolean) => void;
  demo: boolean;
  fallback: boolean;
  navigate?: (v: View) => void;
  openProfileModal?: () => void;
  onLogout?: () => void | Promise<void>;
  isCollapsed?: boolean;
}

export default function Navbar({
  user,
  view,
  nav,
  selected,
  mobile,
  setMobile,
  demo,
  fallback,
  navigate,
  openProfileModal,
  onLogout,
  isCollapsed,
}: NavbarProps) {
  const pathname = usePathname() || "/";
  const roleKey = normalizeRole(user.role);
  const {
    activeCompany,
    setActiveCompany,
    companyInfo,
    companies,
    allowedCompanies,
    refreshCompanies,
  } = useCompany();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [companySubOpen, setCompanySubOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [showAllCompaniesModal, setShowAllCompaniesModal] = useState(false);
  const [companyModalSearch, setCompanyModalSearch] = useState("");
  const [companyModalFilter, setCompanyModalFilter] = useState<
    "all" | "allowed" | "locked"
  >("all");
  const [lockedToastMsg, setLockedToastMsg] = useState<string | null>(null);
  const [showManualModal, setShowManualModal] = useState(false);
  const [showRoleFlowModal, setShowRoleFlowModal] = useState(false);
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);

  const [dynamicCompanies, setDynamicCompanies] = useState<DynamicCompanyItem[]>(
    [],
  );
  const [isLoadingCompanies, setIsLoadingCompanies] = useState(false);
  const [failedLogoIds, setFailedLogoIds] = useState<Record<string, boolean>>(
    {},
  );
  const dropdownRef = useRef<HTMLDivElement>(null);
  const profileDropdownRef = useRef<HTMLDivElement>(null);
  const lockedToastTimerRef = useRef<number | null>(null);

  const triggerLockedCompanyToast = () => {
    setLockedToastMsg(
      "คุณยังไม่ได้รับสิทธิ์เข้าถึงพื้นที่เรียนรู้ของบริษัทนี้ กรุณาติดต่อผู้ดูแลระบบ",
    );
    if (typeof window !== "undefined") {
      if (lockedToastTimerRef.current) {
        window.clearTimeout(lockedToastTimerRef.current);
      }
      lockedToastTimerRef.current = window.setTimeout(() => {
        setLockedToastMsg(null);
      }, 3600);
    }
  };

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && lockedToastTimerRef.current) {
        window.clearTimeout(lockedToastTimerRef.current);
      }
    };
  }, []);

  // ดึงรายชื่อบริษัททั้งหมดจาก API (MongoDB) เพื่อไม่ให้ Hardcode
  const fetchCompanies = () => {
    setIsLoadingCompanies(true);
    fetch("/api/companies?lite=1", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (
          data.ok &&
          Array.isArray(data.companies) &&
          data.companies.length > 0
        ) {
          setDynamicCompanies(data.companies);
        }
      })
      .catch((err) => {
        console.warn("Failed to load companies in Navbar:", err);
      })
      .finally(() => {
        setIsLoadingCompanies(false);
      });
  };

  useEffect(() => {
    fetchCompanies();
  }, []);

  // เมื่อผู้ใช้กดเปิด Dropdown ให้ refresh ข้อมูล เพื่อให้เห็นบริษัทที่พึ่งสร้างใหม่ทันที
  useEffect(() => {
    if (dropdownOpen) {
      fetchCompanies();
      void refreshCompanies();
    }
  }, [dropdownOpen, refreshCompanies]);

  // Close dropdowns when clicking outside or pressing Escape
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
      if (
        profileDropdownRef.current &&
        !profileDropdownRef.current.contains(event.target as Node)
      ) {
        setProfileDropdownOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setDropdownOpen(false);
        setProfileDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const isSuperAdmin = isSuperAdminRole(user.role);
  const isAdmin = isAdminRole(user.role);
  const hasWildcardCompanyAccess =
    isSuperAdmin ||
    (Array.isArray(user.allowedCompanies) &&
      user.allowedCompanies.some((c) => {
        const raw = String(c || "").trim();
        return raw === "*" || normalizeCompanyCode(raw) === "ALL";
      }));

  // แปลงรายการบริษัททั้งหมดในระบบจาก dynamicCompanies หรือ fallback ไปยัง default config (ไม่ซ่อนบริษัทที่ไม่มีสิทธิ์)
  const allCompanyOptions = useMemo(() => {
    const byId = new Map<
      string,
      {
        id: string;
        name: string;
        shortName: string;
        description: string;
        logoUrl: string;
      }
    >();

    // 1. บริษัทพื้นฐานของระบบ
    for (const compId of companies) {
      const normId = normalizeCompanyCode(compId) || compId;
      const info = COMPANIES_INFO[normId as keyof typeof COMPANIES_INFO];
      byId.set(normId, {
        id: normId,
        name: info?.fullName || normId,
        shortName: info?.shortName || normId,
        description: info?.description || "",
        logoUrl: (info?.logoPath || "").trim(),
      });
    }

    // 2. บริษัททั้งหมดจากฐานข้อมูล (/api/companies)
    for (const c of dynamicCompanies) {
      const normId = normalizeCompanyCode(c.id) || c.id;
      const fallbackInfo = COMPANIES_INFO[normId as keyof typeof COMPANIES_INFO];
      byId.set(normId, {
        id: normId,
        name: c.name || fallbackInfo?.fullName || normId,
        shortName: c.shortName || c.name || fallbackInfo?.shortName || normId,
        description:
          c.desc || c.description || fallbackInfo?.description || "",
        logoUrl: (c.logoUrl || c.logo || fallbackInfo?.logoPath || "").trim(),
      });
    }

    return Array.from(byId.values());
  }, [companies, dynamicCompanies]);

  const allowedCompanySet = useMemo(
    () =>
      new Set(
        allowedCompanies.map((ac) => normalizeCompanyCode(ac)).filter(Boolean),
      ),
    [allowedCompanies],
  );

  // เรียงลำดับ: 1) บริษัทที่กำลังใช้งานอยู่ (Active) -> 2) บริษัทที่มีสิทธิ์เข้าถึง -> 3) บริษัทที่ล็อกไว้
  const normalizedActiveCompany = normalizeCompanyCode(activeCompany);
  const sortedCompanyOptions = useMemo(() => {
    return allCompanyOptions
      .map((comp) => {
        const normCompId = normalizeCompanyCode(comp.id);
        const isSelected = normalizedActiveCompany === normCompId;
        const isAllowed =
          hasWildcardCompanyAccess || allowedCompanySet.has(normCompId);
        return {
          ...comp,
          normCompId,
          isSelected,
          isAllowed,
        };
      })
      .sort((a, b) => {
        if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
        if (a.isAllowed !== b.isAllowed) return a.isAllowed ? -1 : 1;
        return a.shortName.localeCompare(b.shortName, "th");
      });
  }, [
    allCompanyOptions,
    normalizedActiveCompany,
    hasWildcardCompanyAccess,
    allowedCompanySet,
  ]);

  const totalCompaniesCount = sortedCompanyOptions.length;
  const accessibleCompaniesCount = useMemo(
    () => sortedCompanyOptions.filter((c) => c.isAllowed).length,
    [sortedCompanyOptions],
  );
  const lockedCompaniesCount = totalCompaniesCount - accessibleCompaniesCount;

  const filteredModalCompanies = useMemo(() => {
    const q = companyModalSearch.trim().toLocaleLowerCase();
    return sortedCompanyOptions.filter((comp) => {
      if (companyModalFilter === "allowed" && !comp.isAllowed) return false;
      if (companyModalFilter === "locked" && comp.isAllowed) return false;
      if (!q) return true;
      const haystack =
        `${comp.id} ${comp.name} ${comp.shortName} ${comp.description}`.toLocaleLowerCase();
      return haystack.includes(q);
    });
  }, [sortedCompanyOptions, companyModalSearch, companyModalFilter]);

  return (
    <header
      className={`topbar fixed top-0 left-0 w-full z-50 bg-white/80 backdrop-blur-md border-b border-gray-100 transition-all duration-300 ease-in-out ${isCollapsed
        ? "collapsed lg:left-20 lg:w-[calc(100%-5rem)]"
        : "lg:left-64 lg:w-[calc(100%-16rem)]"
        }`}
    >
      <div className="navbar-left flex items-center gap-2 min-w-0">
        <button
          type="button"
          className="flex lg:hidden items-center justify-center w-9 h-9 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors flex-shrink-0 cursor-pointer"
          aria-label="เปิดเมนู"
          aria-expanded={mobile}
          onClick={() => setMobile(true)}
        >
          <Menu size={20} />
        </button>

        <div className="breadcrumb flex items-center gap-1.5 sm:gap-2 truncate">
          <span className="truncate">{companyInfo.shortName || companyInfo.name}</span>
          <span>/</span>
          {pathname.startsWith("/admin/permissions") ? (
            <>
              <span className="text-slate-500">จัดการระบบ</span>
              <span>/</span>
              <b className="truncate">กำหนดสิทธิ์การใช้งาน</b>
            </>
          ) : pathname.startsWith("/admin/reports") ? (
            <>
              <span className="text-slate-500">จัดการระบบ</span>
              <span>/</span>
              <b className="truncate">รายงานผู้เรียน</b>
            </>
          ) : pathname.startsWith("/admin/users") ? (
            <>
              <span className="text-slate-500">จัดการระบบ</span>
              <span>/</span>
              <b className="truncate">รายชื่อผู้ใช้งาน</b>
            </>
          ) : pathname.startsWith("/admin/companies") ? (
            <>
              <span className="text-slate-500">จัดการระบบ</span>
              <span>/</span>
              <b className="truncate">จัดการบริษัท</b>
            </>
          ) : pathname.startsWith("/admin/courses") ||
            pathname === "/admin" ||
            view === "admin" ? (
            <>
              <span className="text-slate-500">จัดการระบบ</span>
              <span>/</span>
              <b className="truncate">จัดการหลักสูตร</b>
            </>
          ) : (
            <b className="truncate">
              {selected ? "ห้องเรียน" : nav.find((n) => n[0] === view)?.[2]}
            </b>
          )}
        </div>
      </div>

      <div className="top-right flex items-center gap-2 sm:gap-3 flex-shrink-0">
        {demo && (
          <span className="demo-label hidden sm:inline-block">
            {fallback ? "TEMP DEMO" : "DEMO"}
          </span>
        )}

        {/* ระบบการแจ้งเตือน (Notification Dropdown) */}
        <NotificationMenu navigate={navigate} />

        {/* ปุ่มไอคอนฟันเฟือง (Settings Menu: บริษัท, คู่มือ, Flow) */}
        <div className="relative inline-block" ref={dropdownRef}>
          <button
            type="button"
            className={`company-gear-btn flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200 ring-1 ring-inset ring-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 shadow-sm transition-all cursor-pointer ${
              dropdownOpen
                ? "border-emerald-600 ring-2 ring-emerald-500/20 text-emerald-700 bg-emerald-50/50"
                : ""
            }`}
            onClick={() => {
              setProfileDropdownOpen(false);
              setDropdownOpen((prev) => !prev);
            }}
            title="การตั้งค่า คู่มือ และสลับบริษัท"
            aria-label="การตั้งค่า คู่มือ และสลับบริษัท"
            aria-expanded={dropdownOpen}
          >
            <Settings
              size={19}
              className={`transition-transform duration-300 ${
                dropdownOpen
                  ? "rotate-90 text-emerald-700"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            />
          </button>

          {dropdownOpen && (
            <div
              className="fixed left-1/2 -translate-x-1/2 top-[60px] w-[92vw] max-w-[340px] mt-3 sm:absolute sm:left-auto sm:right-0 sm:translate-x-0 sm:top-full sm:w-80 sm:max-w-none sm:mt-2 z-50 bg-white shadow-2xl border border-slate-100 rounded-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
              role="menu"
            >
              {/* ส่วนหัว Dropdown */}
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-100">
                <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                  <Settings size={13} className="text-emerald-700" />
                  ตั้งค่าระบบและช่วยเหลือ
                </span>
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-full">
                  {activeCompany}
                </span>
              </div>

              <div className="p-2 space-y-1 max-h-[75vh] overflow-y-auto">
                {/* ---------------------------------------------------
                    ตัวเลือกที่ 1: จัดการ/สลับบริษัท (Accordion ย่อย)
                   --------------------------------------------------- */}
                <div className="rounded-xl border border-transparent bg-white overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setCompanySubOpen((prev) => !prev)}
                    aria-expanded={companySubOpen}
                    className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl text-left transition-colors cursor-pointer ${companySubOpen
                      ? "bg-emerald-50/70 text-emerald-950"
                      : "hover:bg-slate-50 text-slate-800"
                      }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${companySubOpen
                          ? "bg-emerald-700 text-white shadow-2xs"
                          : "bg-emerald-50 text-emerald-700"
                          }`}
                      >
                        <Building2 size={18} />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-slate-900 block truncate">
                          1. บริษัท (Company)
                        </span>
                        <span className="text-[11px] text-slate-500 block truncate">
                          ปัจจุบัน: {companyInfo.shortName || companyInfo.name}
                          {isLoadingCompanies ? " · กำลังโหลด..." : ""}
                        </span>
                      </div>
                    </div>

                    <ChevronDown
                      size={16}
                      className={`text-slate-400 shrink-0 transition-transform duration-200 ${companySubOpen ? "rotate-180 text-emerald-700" : ""
                        }`}
                    />
                  </button>

                  {/* Accordion ย่อยแสดงรายชื่อทุกบริษัทในระบบ พร้อมสถานะล็อกสำหรับบริษัทที่ยังไม่ได้รับสิทธิ์ */}
                  {companySubOpen && (
                    <div className="mt-1 p-1.5 bg-slate-50/80 rounded-xl border border-slate-100 space-y-1.5">
                      <div className="px-2.5 py-1 text-[10.5px] font-semibold text-slate-500 flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1">
                          <Building2 size={11} className="text-emerald-700" />
                          <span>
                            สิทธิ์เข้าถึง {accessibleCompaniesCount} จากทั้งหมด{" "}
                            {totalCompaniesCount} บริษัท
                          </span>
                        </span>
                      </div>

                      {/* กล่องรายการบริษัท (จำกัดความสูง + เลื่อนดูได้ลื่นไหล) */}
                      <div
                        className="max-h-64 overflow-y-auto overscroll-contain touch-pan-y pr-1 space-y-1.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200 [&::-webkit-scrollbar-track]:bg-transparent"
                        style={{ WebkitOverflowScrolling: "touch" }}
                      >
                        {sortedCompanyOptions.map((comp) => {
                          const { isSelected, isAllowed } = comp;

                          return (
                            <button
                              key={comp.id}
                              type="button"
                              role="menuitem"
                              aria-disabled={!isAllowed}
                              className={`w-full flex items-center gap-2.5 p-2 rounded-lg transition text-left ${
                                isSelected
                                  ? "bg-emerald-600 text-white shadow-2xs cursor-pointer"
                                  : isAllowed
                                    ? "bg-white hover:bg-emerald-50/60 text-slate-800 border border-slate-100 cursor-pointer"
                                    : "opacity-60 bg-slate-50/80 text-slate-500 border border-slate-200/70 cursor-not-allowed"
                              }`}
                              onClick={() => {
                                if (isAllowed) {
                                  setActiveCompany(comp.id);
                                  setDropdownOpen(false);
                                  setMobile(false);
                                } else {
                                  triggerLockedCompanyToast();
                                }
                              }}
                              title={
                                !isAllowed
                                  ? "คุณยังไม่ได้รับสิทธิ์เข้าถึงพื้นที่เรียนรู้ของบริษัทนี้ กรุณาติดต่อผู้ดูแลระบบ"
                                  : comp.name
                              }
                            >
                              {comp.logoUrl && !failedLogoIds[comp.id] ? (
                                <div className="w-8 h-8 rounded-lg bg-white border border-slate-200/80 p-1 flex items-center justify-center shrink-0">
                                  {comp.logoUrl.startsWith("data:") ? (
                                    <img
                                      src={comp.logoUrl}
                                      alt={comp.name}
                                      className="w-full h-full object-contain"
                                      onError={() =>
                                        setFailedLogoIds((prev) => ({
                                          ...prev,
                                          [comp.id]: true,
                                        }))
                                      }
                                    />
                                  ) : (
                                    <Image
                                      src={comp.logoUrl}
                                      alt={comp.name}
                                      width={26}
                                      height={26}
                                      unoptimized={comp.logoUrl.startsWith("http")}
                                      className="w-full h-full object-contain"
                                      onError={() =>
                                        setFailedLogoIds((prev) => ({
                                          ...prev,
                                          [comp.id]: true,
                                        }))
                                      }
                                    />
                                  )}
                                </div>
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-xs flex items-center justify-center shrink-0">
                                  {(comp.id || comp.name || "CO")
                                    .trim()
                                    .slice(0, 2)
                                    .toUpperCase()}
                                </div>
                              )}

                              <div className="min-w-0 flex-1">
                                <span
                                  className={`font-bold text-xs truncate block ${
                                    isSelected
                                      ? "text-white"
                                      : isAllowed
                                        ? "text-slate-900"
                                        : "text-slate-600"
                                  }`}
                                >
                                  {comp.shortName || comp.name}
                                </span>
                                <small
                                  className={`text-[10px] line-clamp-1 block ${
                                    isSelected
                                      ? "text-emerald-100"
                                      : "text-slate-500"
                                  }`}
                                >
                                  {comp.description || `รหัสบริษัท: ${comp.id}`}
                                </small>
                              </div>

                              {isSelected ? (
                                <Check
                                  size={15}
                                  className="text-white shrink-0 ml-1"
                                />
                              ) : !isAllowed ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-500 text-[11px] font-medium shrink-0 ml-1">
                                  <Lock size={11} className="shrink-0" />
                                  <span>ล็อกไว้</span>
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>

                      {/* ปุ่ม "ดูบริษัททั้งหมด (Y)" แสดงเมื่อมีบริษัทมากกว่า 4 บริษัท */}
                      {totalCompaniesCount > 4 && (
                        <button
                          type="button"
                          onClick={() => {
                            setDropdownOpen(false);
                            setCompanyModalSearch("");
                            setCompanyModalFilter("all");
                            setShowAllCompaniesModal(true);
                          }}
                          className="w-full mt-1 py-2 px-3 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-200/80 ring-1 ring-inset ring-emerald-200/80 text-emerald-700 hover:text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                        >
                          <Building2 size={13} />
                          <span>ดูบริษัททั้งหมด ({totalCompaniesCount})</span>
                          <ArrowRight size={12} />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* ---------------------------------------------------
                    ตัวเลือกที่ 2: คู่มือการใช้งาน (User Manual)
                   --------------------------------------------------- */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setDropdownOpen(false);
                    setShowManualModal(true);
                  }}
                  className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 group-hover:bg-emerald-700 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                      <BookOpen size={18} />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs sm:text-sm font-bold text-slate-900 block truncate">
                        2. คู่มือการใช้งาน (Manual)
                      </span>
                      <span className="text-[11px] text-slate-500 block truncate">
                        วิธีเข้าเรียน การสอบ และเทคนิคใช้งานระบบ
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    size={16}
                    className="text-slate-400 group-hover:text-emerald-700 shrink-0 transition-transform group-hover:translate-x-0.5"
                  />
                </button>

                {/* ---------------------------------------------------
                    ตัวเลือกที่ 3: ขั้นตอนการทำงานตามสิทธิ์ (Role Flow)
                   --------------------------------------------------- */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setDropdownOpen(false);
                    setShowRoleFlowModal(true);
                  }}
                  className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 group-hover:bg-emerald-700 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                      <GitBranch size={18} />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs sm:text-sm font-bold text-slate-900 block truncate">
                        3. ขั้นตอนตามสิทธิ์ (Role Flow)
                      </span>
                      <span className="text-[11px] text-slate-500 block truncate">
                        ดู Flow ของ {getRoleLabel(user.role)} และบทบาทอื่น
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    size={16}
                    className="text-slate-400 group-hover:text-emerald-700 shrink-0 transition-transform group-hover:translate-x-0.5"
                  />
                </button>

                {/* ---------------------------------------------------
                    ตัวเลือกที่ 4: สิทธิ์การใช้งาน (Permissions Flow)
                   --------------------------------------------------- */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setDropdownOpen(false);
                    setShowPermissionsModal(true);
                  }}
                  className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 group-hover:bg-emerald-700 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                      <ShieldCheck size={18} />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs sm:text-sm font-bold text-slate-900 block truncate">
                        4. สิทธิ์การใช้งาน (Permissions)
                      </span>
                      <span className="text-[11px] text-slate-500 block truncate">
                        {isAdmin
                          ? "ดูแผนผังสิทธิ์ของทุกบทบาทในระบบ"
                          : "ตรวจสอบสิทธิ์การใช้งานปัจจุบันของคุณ"}
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    size={16}
                    className="text-slate-400 group-hover:text-emerald-700 shrink-0 transition-transform group-hover:translate-x-0.5"
                  />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* วงกลม Avatar โปรไฟล์ผู้ใช้ พร้อม Profile Dropdown แสดงชื่อ อีเมล และป้าย Role Badge */}
        <div className="relative inline-block" ref={profileDropdownRef}>
          <button
            type="button"
            onClick={() => {
              setDropdownOpen(false);
              setProfileDropdownOpen((prev) => !prev);
            }}
            title="ข้อมูลบัญชีและบทบาทผู้ใช้งาน"
            aria-label="ข้อมูลบัญชีและบทบาทผู้ใช้งาน"
            aria-expanded={profileDropdownOpen}
            className={
              "avatar small flex-shrink-0 role-" +
              roleKey +
              " hover:opacity-90 hover:scale-105 transition-transform flex items-center justify-center text-decoration-none cursor-pointer border-0 p-0 overflow-hidden " +
              (profileDropdownOpen ? "ring-2 ring-emerald-500/30" : "")
            }
          >
            <UserAvatar
              src={user.avatarUrl}
              name={user.name}
              initialsLength={1}
              className="w-full h-full bg-transparent text-inherit text-xs font-bold"
            />
          </button>

          {profileDropdownOpen && (
            <div
              className="fixed right-3 top-[60px] w-[88vw] max-w-[300px] mt-2 sm:absolute sm:right-0 sm:top-full sm:w-72 sm:max-w-none sm:mt-2 z-50 bg-white shadow-lg border border-slate-200/80 rounded-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
              role="menu"
            >
              {/* ส่วนหัว: ข้อมูลผู้ใช้ + อีเมล + ป้าย Role Badge */}
              <div className="p-3.5 bg-gradient-to-br from-slate-50 via-white to-emerald-50/40 border-b border-slate-100">
                <div className="flex items-start gap-3">
                  <UserAvatar
                    src={user.avatarUrl}
                    name={user.name}
                    initialsLength={1}
                    className={
                      "avatar small flex-shrink-0 role-" +
                      roleKey +
                      " shadow-xs"
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className="text-sm font-bold text-slate-900 truncate m-0 leading-snug"
                      title={user.name}
                    >
                      {user.name}
                    </p>
                    {user.email && (
                      <p
                        className="text-xs text-slate-500 truncate m-0 mt-0.5"
                        title={user.email}
                      >
                        {user.email}
                      </p>
                    )}

                    {/* ป้ายแสดงบทบาท (Role Badge) และสังกัดบริษัท */}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className={
                          "topbar-role-badge inline-flex items-center gap-1 " +
                          roleKey
                        }
                      >
                        <ShieldCheck size={12} className="shrink-0" />
                        <span>{getRoleLabel(user.role)}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200/80 text-[11px] font-semibold">
                        <Building2 size={11} className="text-emerald-700 shrink-0" />
                        <span>{activeCompany}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* รายการเมนูใน Profile Dropdown */}
              <div className="p-1.5 bg-white">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileDropdownOpen(false);
                    if (openProfileModal) {
                      openProfileModal();
                    } else if (navigate) {
                      navigate("profile");
                    } else {
                      window.location.href = "/profile";
                    }
                  }}
                  className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg hover:bg-emerald-50/80 text-slate-700 hover:text-emerald-900 text-xs font-semibold transition-colors cursor-pointer group"
                >
                  <span className="inline-flex items-center gap-2">
                    <UserIcon
                      size={15}
                      className="text-emerald-700 shrink-0"
                    />
                    <span>ดูโปรไฟล์และตั้งค่าบัญชี</span>
                  </span>
                  <ChevronRight
                    size={15}
                    className="text-slate-400 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-all shrink-0"
                  />
                </button>

                <div className="my-1 border-t border-slate-100" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    setProfileDropdownOpen(false);
                    if (onLogout) {
                      await onLogout();
                      return;
                    }
                    try {
                      if (typeof window !== "undefined") {
                        window.localStorage.removeItem("aag_auth_token");
                      }
                      await fetch("/api/auth/logout", {
                        method: "POST",
                        credentials: "same-origin",
                        headers: { "bypass-tunnel-reminder": "true" },
                      });
                    } finally {
                      if (typeof window !== "undefined") {
                        window.location.href = "/";
                      }
                    }
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-red-600 hover:bg-red-50 hover:text-red-700 text-xs font-semibold transition-colors cursor-pointer group"
                >
                  <LogOut
                    size={15}
                    className="text-red-500 group-hover:text-red-600 shrink-0"
                  />
                  <span>ออกจากระบบ</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Toast แจ้งเตือนเมื่อคลิกบริษัทที่ล็อกไว้ */}
      {lockedToastMsg &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="fixed top-4 right-4 z-[140] max-w-sm bg-white/95 backdrop-blur-md border border-amber-200/90 shadow-lg shadow-slate-900/10 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 animate-in fade-in slide-in-from-top-2 duration-150"
          >
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 border border-amber-200/70 flex items-center justify-center shrink-0">
              <Lock size={14} />
            </div>
            <p className="text-xs font-semibold text-slate-700 leading-snug m-0 flex-1">
              {lockedToastMsg}
            </p>
            <button
              type="button"
              onClick={() => setLockedToastMsg(null)}
              className="text-slate-400 hover:text-slate-600 p-1 rounded-md cursor-pointer"
              aria-label="ปิดการแจ้งเตือน"
            >
              <X size={13} />
            </button>
          </div>,
          document.body,
        )}

      {/* Modal "พื้นที่เรียนรู้ทั้งหมด" (Grid 2 คอลัมน์ + ช่องค้นหา + แยกสถานะเข้าได้/ล็อกไว้) */}
      {showAllCompaniesModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-150"
            onClick={() => setShowAllCompaniesModal(false)}
            role="dialog"
            aria-modal="true"
            aria-label="พื้นที่เรียนรู้ทั้งหมด"
          >
            <div
              className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[88vh] my-auto animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                    <Building2 size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold text-slate-900 m-0 truncate">
                      พื้นที่เรียนรู้ทั้งหมด
                    </h3>
                    <p className="text-xs text-slate-500 m-0 mt-0.5">
                      สิทธิ์เข้าถึง{" "}
                      <b className="text-emerald-700">
                        {accessibleCompaniesCount}
                      </b>{" "}
                      จากทั้งหมด <b>{totalCompaniesCount}</b> บริษัท
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllCompaniesModal(false)}
                  className="w-8 h-8 rounded-xl bg-white border border-slate-200/80 ring-1 ring-inset ring-slate-200/80 text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  aria-label="ปิดหน้าต่าง"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Search & Filter Toolbar */}
              <div className="px-5 py-3 bg-white border-b border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <div className="relative flex-1">
                  <Search
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={companyModalSearch}
                    onChange={(e) => setCompanyModalSearch(e.target.value)}
                    placeholder="ค้นหาชื่อบริษัท หรือรหัสบริษัท..."
                    className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 outline-none transition"
                  />
                  {companyModalSearch && (
                    <button
                      type="button"
                      onClick={() => setCompanyModalSearch("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="ล้างคำค้นหา"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl shrink-0">
                  <button
                    type="button"
                    onClick={() => setCompanyModalFilter("all")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      companyModalFilter === "all"
                        ? "bg-white text-emerald-800 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    ทั้งหมด ({totalCompaniesCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompanyModalFilter("allowed")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      companyModalFilter === "allowed"
                        ? "bg-white text-emerald-800 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    เข้าถึงได้ ({accessibleCompaniesCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompanyModalFilter("locked")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      companyModalFilter === "locked"
                        ? "bg-white text-slate-800 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    ล็อกไว้ ({lockedCompaniesCount})
                  </button>
                </div>
              </div>

              {/* Company Cards Grid (2 คอลัมน์) */}
              <div
                className="p-5 overflow-y-auto overscroll-contain flex-1 bg-slate-50/40"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {filteredModalCompanies.length === 0 ? (
                  <div className="py-12 px-4 text-center bg-white rounded-2xl border border-dashed border-slate-200 flex flex-col items-center justify-center gap-2">
                    <AlertCircle size={22} className="text-slate-300" />
                    <p className="text-xs sm:text-sm font-semibold text-slate-600 m-0">
                      ไม่พบบริษัทที่ตรงกับเงื่อนไขการค้นหา
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {filteredModalCompanies.map((comp) => {
                      const { isSelected, isAllowed } = comp;

                      return (
                        <button
                          key={comp.id}
                          type="button"
                          aria-disabled={!isAllowed}
                          onClick={() => {
                            if (isAllowed) {
                              setActiveCompany(comp.id);
                              setShowAllCompaniesModal(false);
                              setMobile(false);
                            } else {
                              triggerLockedCompanyToast();
                            }
                          }}
                          className={`group flex items-start gap-3 p-3.5 rounded-2xl border text-left transition-all ${
                            isSelected
                              ? "bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-500/30 shadow-md cursor-pointer"
                              : isAllowed
                                ? "bg-white hover:bg-emerald-50/50 text-slate-800 border-slate-200/90 hover:border-emerald-300 ring-1 ring-inset ring-slate-200/80 hover:ring-emerald-300 shadow-2xs cursor-pointer"
                                : "opacity-60 bg-slate-50/80 text-slate-500 border-slate-200/70 ring-1 ring-inset ring-slate-200/60 cursor-not-allowed"
                          }`}
                        >
                          {comp.logoUrl && !failedLogoIds[comp.id] ? (
                            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 p-1 flex items-center justify-center shrink-0">
                              {comp.logoUrl.startsWith("data:") ? (
                                <img
                                  src={comp.logoUrl}
                                  alt={comp.name}
                                  className="w-full h-full object-contain"
                                  onError={() =>
                                    setFailedLogoIds((prev) => ({
                                      ...prev,
                                      [comp.id]: true,
                                    }))
                                  }
                                />
                              ) : (
                                <Image
                                  src={comp.logoUrl}
                                  alt={comp.name}
                                  width={32}
                                  height={32}
                                  unoptimized={comp.logoUrl.startsWith("http")}
                                  className="w-full h-full object-contain"
                                  onError={() =>
                                    setFailedLogoIds((prev) => ({
                                      ...prev,
                                      [comp.id]: true,
                                    }))
                                  }
                                />
                              )}
                            </div>
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-sm flex items-center justify-center shrink-0">
                              {(comp.id || comp.name || "CO")
                                .trim()
                                .slice(0, 2)
                                .toUpperCase()}
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`font-bold text-sm truncate block ${
                                  isSelected
                                    ? "text-white"
                                    : isAllowed
                                      ? "text-slate-900 group-hover:text-emerald-800"
                                      : "text-slate-600"
                                }`}
                              >
                                {comp.shortName || comp.name}
                              </span>

                              {isSelected ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 text-white text-[10.5px] font-bold shrink-0">
                                  <Check size={11} />
                                  <span>กำลังใช้งาน</span>
                                </span>
                              ) : !isAllowed ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-500 text-[11px] font-medium shrink-0">
                                  <Lock size={11} className="shrink-0" />
                                  <span>ล็อกไว้</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10.5px] font-semibold shrink-0">
                                  <span>เข้าได้</span>
                                </span>
                              )}
                            </div>

                            <p
                              className={`text-xs line-clamp-2 mt-1 mb-0 leading-relaxed ${
                                isSelected
                                  ? "text-emerald-100"
                                  : "text-slate-500"
                              }`}
                            >
                              {comp.description ||
                                `พื้นที่การเรียนรู้สำหรับบุคลากรในสังกัด ${comp.name}`}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Modals สำหรับคู่มือการใช้งาน, ขั้นตอนการทำงาน และ แผนผังสิทธิ์การใช้งาน */}
      <ManualModal
        isOpen={showManualModal}
        onClose={() => setShowManualModal(false)}
      />
      <RoleFlowModal
        isOpen={showRoleFlowModal}
        onClose={() => setShowRoleFlowModal(false)}
        userRole={user.role}
      />
      <PermissionsFlowModal
        isOpen={showPermissionsModal}
        onClose={() => setShowPermissionsModal(false)}
        userRole={user.role}
        userCompany={user.company || activeCompany}
        userPermissions={user.permissions}
        userAllowedCompanies={allowedCompanies}
      />
    </header>
  );
}
