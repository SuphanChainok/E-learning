"use client";

import { useState, useEffect, Fragment } from "react";
import { createPortal } from "react-dom";
import {
  X,
  ShieldCheck,
  ArrowRight,
  BookOpen,
  PlayCircle,
  ClipboardCheck,
  Award,
  CheckCircle2,
  FolderPlus,
  BarChart3,
  Building2,
  Users,
  UserCog,
  GraduationCap,
  Briefcase,
  Crown,
  Lock,
  Unlock,
} from "lucide-react";
import {
  type PrimaryRole,
  normalizeRole,
  isAdminRole,
} from "../../lib/types";
import {
  PERMISSION_FLOW,
  getEffectivePermissions,
  type PermissionKey,
} from "../../lib/permissions";

export interface PermissionsFlowModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole?: string | null;
  userCompany?: string;
  userPermissions?: string[];
  userAllowedCompanies?: string[];
}

interface PermissionNode {
  label: string;
  sublabel: string;
  icon: React.ReactNode;
}

interface RolePermissionConfig {
  id: PrimaryRole;
  title: string;
  enTitle: string;
  scopeBadge: string;
  description: string;
  headerIcon: React.ReactNode;
  nodes: PermissionNode[];
  allowedActions: string[];
  restrictedActions: string[];
}

const ROLE_PERMISSIONS: Record<PrimaryRole, RolePermissionConfig> = {
  employee: {
    id: "employee",
    title: "ผู้เข้าอบรม",
    enTitle: "Learner",
    scopeBadge: "สิทธิ์พื้นฐาน 4 เมนู (ระดับ 1: การเรียนรู้)",
    description:
      "สิทธิ์มาตรฐานสำหรับพนักงานในการเข้าเรียนวิดีโอ/PDF ทำแบบทดสอบอัตโนมัติ และรับใบประกาศนียบัตรตามบริษัทและคอร์สที่ได้รับอนุญาต",
    headerIcon: <GraduationCap size={17} />,
    nodes: [
      {
        label: "1. ภาพรวมของฉัน",
        sublabel: "สถิติ & คอร์สแนะนำ",
        icon: <BookOpen size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "2. สำรวจคอร์สเรียน",
        sublabel: "เลือกคอร์สตามบริษัท/สิทธิ์",
        icon: <PlayCircle size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "3. การเรียนรู้ของฉัน",
        sublabel: "Auto-Complete 100% + Quiz",
        icon: <ClipboardCheck size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "4. ใบประกาศนียบัตร",
        sublabel: "เปิดดูและพิมพ์ใบรับรอง PDF",
        icon: <Award size={15} className="text-emerald-700 shrink-0" />,
      },
    ],
    allowedActions: [
      "เรียนวิดีโอและอ่านเอกสาร PDF จนครบ 100% พร้อมเด้งแบบทดสอบอัตโนมัติและรับใบประกาศนียบัตร",
      "ตั้งรหัสผ่านครั้งแรกผ่านปุ่ม 'ยังไม่มีรหัสผ่าน?' และสลับบริษัทได้ตามรายการ allowedCompanies",
    ],
    restrictedActions: [
      "ไม่สามารถเข้าหน้าจัดการหลักสูตร รายงานผู้เรียน หรือตั้งค่าระบบ (เว้นแต่ Admin ปลดล็อกสิทธิ์เพิ่มเติมให้รายบุคคล)",
    ],
  },
  manager: {
    id: "manager",
    title: "ผู้จัดการเรียน",
    enTitle: "Instructor / Manager",
    scopeBadge: "สิทธิ์มาตรฐาน 6 เมนู (ระดับ 1–2: การเรียนรู้ + การสอนและรายงาน)",
    description:
      "สิทธิ์ในการสร้างหลักสูตร อัปโหลดวิดีโอ/PDF ตั้งชุดข้อสอบหลายข้อ และตรวจสอบรายงานผู้เรียนพร้อม Export Excel 2 ชีตแยกเฉพาะบริษัท",
    headerIcon: <Briefcase size={17} />,
    nodes: [
      {
        label: "1–4. สิทธิ์ผู้เรียนทั้งหมด",
        sublabel: "เรียน สอบ และรับใบประกาศฯ",
        icon: <CheckCircle2 size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "5. จัดการหลักสูตร",
        sublabel: "สร้างคอร์ส วิดีโอ/PDF & ข้อสอบ",
        icon: <FolderPlus size={15} className="text-sky-700 shrink-0" />,
      },
      {
        label: "6. รายงานผู้เรียน",
        sublabel: "รายบุคคล/รายคอร์ส & Excel 2 ชีต",
        icon: <BarChart3 size={15} className="text-sky-700 shrink-0" />,
      },
    ],
    allowedActions: [
      "สร้าง แก้ไข และลบหลักสูตร (วิดีโอ MP4/WebM, เอกสาร PDF, แบบทดสอบหลายข้อ) ภายใต้บริษัทที่มีสิทธิ์",
      "ดูรายงานผู้เรียนแบบ Group by Employee (แยกบริษัท 100%) และส่งออก Excel (.xlsx) 2 ชีต",
    ],
    restrictedActions: [
      "ไม่สามารถสร้าง/ลบบริษัท ลบบัญชีผู้ใช้งาน หรือเปิด-ปิดสิทธิ์การใช้งานของผู้อื่นได้",
    ],
  },
  admin: {
    id: "admin",
    title: "ผู้ดูแลระบบ",
    enTitle: "Admin / Super Admin",
    scopeBadge: "สิทธิ์เต็มรูปแบบ 9 เมนู (ระดับ 1–4: ครบทั้งระบบ Multi-Company)",
    description:
      "สิทธิ์ระดับองค์กรในการบริหารบริษัทในเครือ รายชื่อผู้ใช้งาน และกำหนดสิทธิ์เมนู 9 ขั้น + สิทธิ์บริษัท + คอร์สที่เข้าถึงแบบ Real-time",
    headerIcon: <Crown size={17} />,
    nodes: [
      {
        label: "1–6. เรียนรู้ & การสอน/รายงาน",
        sublabel: "คอร์ส & รายงาน Excel 2 ชีต",
        icon: <BarChart3 size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "7. รายชื่อผู้ใช้งาน",
        sublabel: "เพิ่ม/ลบ & ซิงค์ Entra ID",
        icon: <Users size={15} className="text-amber-700 shrink-0" />,
      },
      {
        label: "8. จัดการบริษัท",
        sublabel: "สร้าง/แก้ไขบริษัทแบบ Dynamic",
        icon: <Building2 size={15} className="text-amber-700 shrink-0" />,
      },
      {
        label: "9. กำหนดสิทธิ์การใช้งาน",
        sublabel: "9 เมนู + บริษัท + คอร์ส Auto-Save",
        icon: <UserCog size={15} className="text-amber-700 shrink-0" />,
      },
    ],
    allowedActions: [
      "บริหารบริษัท (/admin/companies) และรายชื่อพนักงานกรองตามบริษัท (/admin/users) พร้อมซิงค์ Microsoft 365",
      "ควบคุมสิทธิ์เมนู 1–9, บทบาท (Role), สิทธิ์เข้าถึงหลายบริษัท และคอร์สที่เข้าถึงรายบุคคล/แบบกลุ่มที่หน้า /admin/permissions",
    ],
    restrictedActions: [],
  },
};

export default function PermissionsFlowModal({
  isOpen,
  onClose,
  userRole,
  userCompany,
  userPermissions,
  userAllowedCompanies,
}: PermissionsFlowModalProps) {
  const currentRole = normalizeRole(userRole);
  const isAdmin = isAdminRole(userRole);

  const [adminFilter, setAdminFilter] = useState<"all" | PrimaryRole>("all");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setAdminFilter("all");
    }
  }, [isOpen]);

  // ปิด Modal ด้วยปุ่ม Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !mounted) return null;

  const effectiveMyPermissions: PermissionKey[] = getEffectivePermissions({
    role: (userRole as PrimaryRole) || "employee",
    permissions: userPermissions,
  });

  const visibleRoles: RolePermissionConfig[] = isAdmin
    ? adminFilter === "all"
      ? [
          ROLE_PERMISSIONS.employee,
          ROLE_PERMISSIONS.manager,
          ROLE_PERMISSIONS.admin,
        ]
      : [ROLE_PERMISSIONS[adminFilter]]
    : [ROLE_PERMISSIONS[currentRole]];

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="permissions-flow-modal-title"
    >
      <div
        className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-100 flex flex-col max-h-[86vh] overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <ShieldCheck size={20} className="text-emerald-200" />
            </div>
            <div className="min-w-0">
              <h3
                id="permissions-flow-modal-title"
                className="text-base sm:text-lg font-extrabold text-white truncate m-0"
              >
                สิทธิ์การใช้งานระบบ (Access Flow 1–9)
              </h3>
              <p className="text-xs text-emerald-100/80 truncate m-0">
                {isAdmin
                  ? "แสดงสถานะสิทธิ์จริงของบัญชีคุณและแผนผังสิทธิ์มาตรฐานของทุกบทบาท"
                  : "ตรวจสอบเมนูและบริษัทที่บัญชีของคุณได้รับสิทธิ์ปลดล็อกในปัจจุบัน"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="ปิดหน้าต่าง"
          >
            <X size={17} />
          </button>
        </div>

        {/* 2. แถบสลับมุมมอง (เฉพาะ Admin) */}
        {isAdmin && (
          <div className="p-2.5 bg-slate-50 border-b border-slate-200/80 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
              {[
                { id: "all", label: "ทั้งหมด (ทุกบทบาท)" },
                { id: "employee", label: "ผู้เข้าอบรม (Learner)" },
                { id: "manager", label: "ผู้จัดการเรียน (Instructor)" },
                { id: "admin", label: "ผู้ดูแลระบบ (Admin)" },
              ].map((tab) => {
                const isActive = adminFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() =>
                      setAdminFilter(tab.id as "all" | PrimaryRole)
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
                      isActive
                        ? "bg-emerald-700 text-white shadow-xs"
                        : "bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-800 ring-1 ring-inset ring-slate-200/80"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* กล่องแสดงสิทธิ์จริงของบัญชีปัจจุบัน (Live Access Flow 1–9 + บริษัท) */}
          <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/35 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
                  <ShieldCheck size={15} />
                </span>
                <div>
                  <div className="text-xs sm:text-sm font-extrabold text-slate-900">
                    สิทธิ์ปัจจุบันของบัญชีคุณ (ปลดล็อก {effectiveMyPermissions.length}/{PERMISSION_FLOW.length} เมนู)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    เชื่อมตรงกับแถบเมนู Sidebar และการเข้าถึงหน้าเว็บแบบ Real-time
                  </div>
                </div>
              </div>
              {userAllowedCompanies && userAllowedCompanies.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {userAllowedCompanies.map((comp) => (
                    <span
                      key={comp}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold"
                    >
                      <Building2 size={10} />
                      {comp}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {PERMISSION_FLOW.map((item, idx) => {
                const unlocked = effectiveMyPermissions.includes(item.key);
                const isLast = idx === PERMISSION_FLOW.length - 1;
                return (
                  <Fragment key={item.key}>
                    <span
                      className={`px-2 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 ${
                        unlocked
                          ? "bg-white border-emerald-300 text-emerald-800 shadow-2xs"
                          : "bg-slate-50 border-slate-200 text-slate-400"
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center ${
                          unlocked
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-200 text-slate-500"
                        }`}
                      >
                        {item.order}
                      </span>
                      {unlocked ? (
                        <Unlock size={10} className="text-emerald-600" />
                      ) : (
                        <Lock size={10} className="text-slate-400" />
                      )}
                      <span>{item.shortLabel}</span>
                    </span>
                    {!isLast && (
                      <ArrowRight size={11} className="text-slate-300 shrink-0" />
                    )}
                  </Fragment>
                );
              })}
            </div>
          </div>

          {/* แผนผังสิทธิ์มาตรฐานแยกตามบทบาท */}
          {visibleRoles.map((roleConfig) => {
            const isMyCurrentRole = roleConfig.id === currentRole;
            return (
              <div
                key={roleConfig.id}
                className={`rounded-2xl border p-4 transition-all ${
                  isMyCurrentRole
                    ? "border-emerald-300 bg-white shadow-xs"
                    : "border-slate-200/90 bg-white"
                }`}
              >
                {/* ส่วนหัวของบทบาท */}
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-2xs">
                      {roleConfig.headerIcon}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm sm:text-base font-extrabold text-slate-900 m-0">
                          {roleConfig.title} ({roleConfig.enTitle})
                        </h4>
                        {isMyCurrentRole && (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 shadow-2xs">
                            บทบาทของคุณ
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-700 block">
                        {roleConfig.scopeBadge}
                        {isMyCurrentRole && userCompany
                          ? ` · สังกัด ${userCompany}`
                          : ""}
                      </span>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed mb-3.5 mt-0">
                  {roleConfig.description}
                </p>

                {/* แผนผัง Flow แนวนอน */}
                <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/70">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 mb-2">
                    ลำดับสิทธิ์มาตรฐาน (Default Access Flow)
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {roleConfig.nodes.map((node, idx) => {
                      const isLast = idx === roleConfig.nodes.length - 1;
                      return (
                        <Fragment key={idx}>
                          <div className="bg-white border border-emerald-200/90 rounded-xl px-3 py-2 text-xs font-medium text-emerald-900 flex items-center gap-2 shadow-2xs">
                            {node.icon}
                            <div>
                              <div className="font-bold text-xs text-slate-900 leading-tight">
                                {node.label}
                              </div>
                              <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                                {node.sublabel}
                              </div>
                            </div>
                          </div>

                          {!isLast && (
                            <ArrowRight
                              size={15}
                              className="text-emerald-400 shrink-0 stroke-[2.5]"
                            />
                          )}
                        </Fragment>
                      );
                    })}
                  </div>
                </div>

                {/* สรุปขอบเขตสิทธิ์ที่ทำได้ / ข้อจำกัด */}
                <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1.5">
                  {roleConfig.allowedActions.map((act, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2 text-xs text-slate-600"
                    >
                      <CheckCircle2
                        size={14}
                        className="text-emerald-600 shrink-0 mt-0.5"
                      />
                      <span>{act}</span>
                    </div>
                  ))}
                  {roleConfig.restrictedActions.map((rest, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2 text-xs text-slate-400"
                    >
                      <Lock size={13} className="text-slate-400 shrink-0 mt-0.5" />
                      <span>{rest}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* 4. Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            บทบาทของคุณ:{" "}
            <strong className="text-emerald-800">
              {ROLE_PERMISSIONS[currentRole].title} (
              {ROLE_PERMISSIONS[currentRole].enTitle})
            </strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
