"use client";
import { useState, useRef, useEffect } from "react";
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
import { useCompany } from "../../lib/company-context";
import type { NavItem } from "./Sidebar";
import NotificationMenu from "./NotificationMenu";
import ManualModal from "../modals/ManualModal";
import RoleFlowModal from "../modals/RoleFlowModal";
import PermissionsFlowModal from "../modals/PermissionsFlowModal";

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
  const [showManualModal, setShowManualModal] = useState(false);
  const [showRoleFlowModal, setShowRoleFlowModal] = useState(false);
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);

  const [dynamicCompanies, setDynamicCompanies] = useState<DynamicCompanyItem[]>(
    [],
  );
  const [isLoadingCompanies, setIsLoadingCompanies] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // ดึงรายชื่อบริษัททั้งหมดจาก API (MongoDB) เพื่อไม่ให้ Hardcode
  const fetchCompanies = () => {
    setIsLoadingCompanies(true);
    fetch("/api/companies")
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

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const isAdmin = isAdminRole(user.role);

  // แปลงรายการบริษัทจาก dynamicCompanies หรือ fallback ไปยัง default config
  const companyOptions =
    dynamicCompanies.length > 0
      ? dynamicCompanies.map((c) => ({
          id: normalizeCompanyCode(c.id) || c.id,
          name: c.name,
          shortName: c.shortName || c.name,
          description: c.desc || c.description || "",
          logoUrl: c.logoUrl || c.logo || "",
        }))
      : companies.map((compId) => {
          const normId = normalizeCompanyCode(compId) || compId;
          const info = COMPANIES_INFO[normId as keyof typeof COMPANIES_INFO];
          return {
            id: normId,
            name: info?.fullName || normId,
            shortName: info?.shortName || normId,
            description: info?.description || "",
            logoUrl: info?.logoPath || "/images/logos/age-logo.png",
          };
        });

  return (
    <header
      className={`topbar fixed top-0 left-0 w-full z-50 bg-white/80 backdrop-blur-md border-b border-gray-100 transition-all duration-300 ease-in-out ${
        isCollapsed
          ? "collapsed md:left-20 md:w-[calc(100%-5rem)]"
          : "md:left-64 md:w-[calc(100%-16rem)]"
      }`}
    >
      <div className="navbar-left flex items-center gap-2 min-w-0">
        <button
          className="mobile-menu icon-button flex-shrink-0"
          aria-label="เปิดเมนู"
          onClick={() => setMobile(!mobile)}
        >
          <Menu />
        </button>

        <div className="breadcrumb flex items-center gap-1.5 sm:gap-2 truncate">
          <span className="truncate">{companyInfo.shortName || companyInfo.name}</span>
          <span>/</span>
          {pathname.startsWith("/admin/reports") ? (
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
            className={`company-gear-btn flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 shadow-sm transition-all cursor-pointer ${
              dropdownOpen
                ? "border-emerald-600 ring-2 ring-emerald-500/20 text-emerald-700 bg-emerald-50/50"
                : ""
            }`}
            onClick={() => setDropdownOpen((prev) => !prev)}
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
                    className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                      companySubOpen
                        ? "bg-emerald-50/70 text-emerald-950"
                        : "hover:bg-slate-50 text-slate-800"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                          companySubOpen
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
                      className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                        companySubOpen ? "rotate-180 text-emerald-700" : ""
                      }`}
                    />
                  </button>

                  {/* Accordion ย่อยแสดงรายชื่อบริษัทจาก /api/companies */}
                  {companySubOpen && (
                    <div className="mt-1 p-1.5 bg-slate-50/80 rounded-xl border border-slate-100 space-y-1">
                      {!isAdmin && (
                        <div className="px-2.5 py-1 text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                          <Lock size={10} />
                          <span>
                            สังกัดของคุณ: {user.company || activeCompany}
                          </span>
                        </div>
                      )}
                      {companyOptions.map((comp) => {
                        const normCompId = normalizeCompanyCode(comp.id);
                        const isSelected =
                          normalizeCompanyCode(activeCompany) === normCompId;
                        const isAllowed =
                          isAdmin ||
                          allowedCompanies.some(
                            (ac) => normalizeCompanyCode(ac) === normCompId,
                          );

                        return (
                          <button
                            key={comp.id}
                            type="button"
                            role="menuitem"
                            disabled={!isAllowed}
                            className={`w-full flex items-center gap-2.5 p-2 rounded-lg transition text-left ${
                              isSelected
                                ? "bg-emerald-600 text-white shadow-2xs"
                                : "bg-white hover:bg-emerald-50/60 text-slate-800 border border-slate-100"
                            } ${
                              !isAllowed
                                ? "opacity-50 cursor-not-allowed"
                                : "cursor-pointer"
                            }`}
                            onClick={() => {
                              if (isAllowed) {
                                setActiveCompany(comp.id);
                                setDropdownOpen(false);
                              }
                            }}
                            title={
                              !isAllowed
                                ? "เฉพาะผู้ดูแลระบบหรือพนักงานสังกัดนี้"
                                : comp.name
                            }
                          >
                            <div className="w-8 h-8 rounded-md bg-white border border-slate-200/80 p-1 flex items-center justify-center shrink-0">
                              {comp.logoUrl ? (
                                comp.logoUrl.startsWith("data:") ? (
                                  <img
                                    src={comp.logoUrl}
                                    alt={comp.name}
                                    className="w-full h-full object-contain"
                                  />
                                ) : (
                                  <Image
                                    src={comp.logoUrl}
                                    alt={comp.name}
                                    width={26}
                                    height={26}
                                    className="w-full h-full object-contain"
                                  />
                                )
                              ) : (
                                <span className="font-extrabold text-[10px] text-slate-700">
                                  {comp.id.slice(0, 3)}
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <span
                                className={`font-bold text-xs truncate block ${
                                  isSelected ? "text-white" : "text-slate-900"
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
                                {comp.description}
                              </small>
                            </div>

                            {isSelected ? (
                              <Check
                                size={15}
                                className="text-white shrink-0 ml-1"
                              />
                            ) : !isAllowed ? (
                              <Lock
                                size={12}
                                className="text-slate-400 shrink-0 ml-1"
                              />
                            ) : null}
                          </button>
                        );
                      })}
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

        <span className={"topbar-role-badge hidden sm:inline-flex " + roleKey}>
          {getRoleLabel(user.role)}
        </span>
        <button
          type="button"
          onClick={() => {
            if (openProfileModal) {
              openProfileModal();
            } else if (navigate) {
              navigate("profile");
            } else {
              window.location.href = "/profile";
            }
          }}
          title="ดูโปรไฟล์และตั้งค่าบัญชี"
          className={
            "avatar small flex-shrink-0 role-" +
            roleKey +
            " hover:opacity-90 hover:scale-105 transition-transform flex items-center justify-center text-decoration-none cursor-pointer border-0 p-0"
          }
        >
          {user.name.charAt(0).toUpperCase()}
        </button>
      </div>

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
      />
    </header>
  );
}
