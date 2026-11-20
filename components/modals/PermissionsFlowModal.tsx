"use client";

import { useState, useEffect } from "react";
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
  FileQuestion,
  BarChart3,
  Building2,
  UserCog,
  Layers,
  Activity,
  GraduationCap,
  Briefcase,
  Crown,
  Lock,
} from "lucide-react";
import {
  type PrimaryRole,
  normalizeRole,
  isAdminRole,
} from "../../lib/types";

export interface PermissionsFlowModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole?: string | null;
  userCompany?: string;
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
    scopeBadge: "ขอบเขต: เฉพาะหลักสูตรในสังกัดบริษัทตนเอง",
    description:
      "สิทธิ์พื้นฐานสำหรับพนักงานในการเข้าเรียนออนไลน์ ทำแบบทดสอบ และรับใบประกาศนียบัตร",
    headerIcon: <GraduationCap size={17} />,
    nodes: [
      {
        label: "เข้าถึงคอร์สในบริษัท",
        sublabel: "ดูคอร์สตามสังกัด",
        icon: <BookOpen size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "รับชมวิดีโอ & บันทึกเวลา",
        sublabel: "ซิงค์ความคืบหน้าอัตโนมัติ",
        icon: <PlayCircle size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "ทำแบบทดสอบ",
        sublabel: "ปลดล็อกเมื่อเรียนครบ 100%",
        icon: <ClipboardCheck size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "รับใบประกาศนียบัตร",
        sublabel: "ดาวน์โหลดและพิมพ์ได้ทันที",
        icon: <Award size={15} className="text-emerald-700 shrink-0" />,
      },
    ],
    allowedActions: [
      "เข้าเรียนและจดบันทึกช่วยจำส่วนตัวในทุกบทเรียนของบริษัทตนเอง",
      "ทำแบบทดสอบวัดผลและดาวน์โหลดใบประกาศนียบัตรเมื่อสอบผ่าน",
    ],
    restrictedActions: [
      "ไม่สามารถสร้าง/แก้ไขคอร์สเรียน หรือสลับไปดูข้อมูลบริษัทอื่นได้",
    ],
  },
  manager: {
    id: "manager",
    title: "ผู้จัดการ",
    enTitle: "Manager",
    scopeBadge: "ขอบเขต: บริหารจัดการภายในบริษัทที่สังกัด",
    description:
      "สิทธิ์ในการสร้างหลักสูตร อัปโหลดวิดีโอ ตั้งค่าข้อสอบ และดูรายงานผลการเรียนของพนักงานในบริษัทตนเอง",
    headerIcon: <Briefcase size={17} />,
    nodes: [
      {
        label: "สิทธิ์ผู้เข้าอบรมทั้งหมด",
        sublabel: "เรียนและรับใบประกาศฯ",
        icon: <CheckCircle2 size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "สร้าง/แก้ไขคอร์สในบริษัท",
        sublabel: "อัปโหลดวิดีโอและหน้าปก",
        icon: <FolderPlus size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "จัดการแบบทดสอบ",
        sublabel: "ตั้งคำถามและเกณฑ์ผ่าน",
        icon: <FileQuestion size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "ดูรายงานผู้เรียนในบริษัท",
        sublabel: "ติดตามผลและส่งออก CSV",
        icon: <BarChart3 size={15} className="text-emerald-700 shrink-0" />,
      },
    ],
    allowedActions: [
      "สร้าง แก้ไข และลบหลักสูตรภายใต้บริษัทของตนเอง",
      "ดูสถิติความคืบหน้าและส่งออกรายงานผู้เรียนเฉพาะในบริษัทตนเอง",
    ],
    restrictedActions: [
      "ไม่สามารถแก้ไขคอร์สของบริษัทอื่น หรือเปลี่ยนบทบาท (Role) ของผู้ใช้ได้",
    ],
  },
  admin: {
    id: "admin",
    title: "ผู้ดูแลระบบ",
    enTitle: "Admin",
    scopeBadge: "ขอบเขต: สิทธิ์สูงสุดครอบคลุมทุกบริษัท (Global Access)",
    description:
      "สิทธิ์เต็มรูปแบบในการบริหารจัดการหลายบริษัท (Multi-Company) กำหนดสิทธิ์ผู้ใช้งาน และดูแลคอร์สทั้งองค์กร",
    headerIcon: <Crown size={17} />,
    nodes: [
      {
        label: "จัดการทุกบริษัท (Multi-Company)",
        sublabel: "เพิ่ม/แก้ไขบริษัท & สลับดูได้ทั้งหมด",
        icon: <Building2 size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "กำหนดสิทธิ์ผู้ใช้ (RBAC)",
        sublabel: "ปรับบทบาท & ซิงค์ Entra ID",
        icon: <UserCog size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "จัดการคอร์สข้ามบริษัท",
        sublabel: "สร้างและดูแลคอร์สทุกบริษัท",
        icon: <Layers size={15} className="text-emerald-700 shrink-0" />,
      },
      {
        label: "ดูภาพรวมระบบทั้งหมด",
        sublabel: "รายงานระดับผู้บริหารทั้งเครือ",
        icon: <Activity size={15} className="text-emerald-700 shrink-0" />,
      },
    ],
    allowedActions: [
      "สร้าง แก้ไข ลบบริษัทในเครือ และสลับบริบทได้ทุกบริษัทบน Navbar",
      "กำหนดสิทธิ์ผู้ใช้ (Learner / Manager / Admin) และจัดการคอร์สได้ทั้งระบบ",
    ],
    restrictedActions: [],
  },
};

export default function PermissionsFlowModal({
  isOpen,
  onClose,
  userRole,
  userCompany,
}: PermissionsFlowModalProps) {
  const currentRole = normalizeRole(userRole);
  const isAdmin = isAdminRole(userRole);

  // สำหรับ Admin สามารถเลือกดู 'all' (เปรียบเทียบทุกบทบาท) หรือเลือกดูเฉพาะบทบาทได้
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

  // Logic การมองเห็นตามสิทธิ์:
  // - ถ้าเป็น Admin: ดูได้ทุกบทบาท (ทั้งหมด หรือตามแท็บที่เลือก)
  // - ถ้าเป็น User ทั่วไป (Learner / Manager): ดูได้เฉพาะแผนผังสิทธิ์ของบทบาทตัวเองเท่านั้น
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
        className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-100 flex flex-col max-h-[85vh] overflow-hidden animate-in zoom-in-95 duration-150"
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
                สิทธิ์การใช้งานระบบ (Permissions Flow)
              </h3>
              <p className="text-xs text-emerald-100/80 truncate m-0">
                {isAdmin
                  ? "มุมมองผู้ดูแลระบบ: แสดงแผนผังลำดับสิทธิ์ของทุกบทบาทในองค์กร"
                  : "ตรวจสอบขอบเขตและลำดับสิทธิ์การใช้งานตามบทบาทปัจจุบันของคุณ"}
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

        {/* 2. แถบสลับมุมมอง (แสดงเฉพาะกรณีเป็น Admin) */}
        {isAdmin && (
          <div className="p-2.5 bg-slate-50 border-b border-slate-200/80 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
              {[
                { id: "all", label: "ทั้งหมด (ทุกบทบาท)" },
                { id: "employee", label: "ผู้เข้าอบรม (Learner)" },
                { id: "manager", label: "ผู้จัดการ (Manager)" },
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
                        : "bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200/70"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. Body: แผนผังสิทธิ์แบบ Flow (สิทธิ์ --> สิทธิ์ --> สิทธิ์) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {visibleRoles.map((roleConfig) => {
            const isMyCurrentRole = roleConfig.id === currentRole;
            return (
              <div
                key={roleConfig.id}
                className={`rounded-2xl border p-4 transition-all ${
                  isMyCurrentRole
                    ? "border-emerald-300 bg-emerald-50/20 shadow-xs"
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
                            สิทธิ์ปัจจุบันของคุณ
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-700 block">
                        {roleConfig.scopeBadge}
                        {isMyCurrentRole && userCompany
                          ? ` (${userCompany})`
                          : ""}
                      </span>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed mb-3.5 mt-0">
                  {roleConfig.description}
                </p>

                {/* แผนผัง Flow แนวนอน: สิทธิ์ --> สิทธิ์ --> สิทธิ์ */}
                <div className="p-3 rounded-xl bg-white border border-emerald-100/90 shadow-2xs">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 mb-2">
                    ลำดับสิทธิ์และการเข้าถึง (Permission Flow)
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {roleConfig.nodes.map((node, idx) => {
                      const isLast = idx === roleConfig.nodes.length - 1;
                      return (
                        <div
                          key={idx}
                          className="flex items-center gap-2 flex-wrap sm:flex-nowrap"
                        >
                          {/* การ์ดสิทธิ์ (Permission Node) */}
                          <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium text-emerald-900 flex items-center gap-2 shadow-2xs hover:bg-emerald-100/60 hover:border-emerald-300 transition-colors">
                            {node.icon}
                            <div>
                              <div className="font-bold text-xs text-emerald-950 leading-tight">
                                {node.label}
                              </div>
                              <div className="text-[10px] text-emerald-700/80 leading-tight mt-0.5">
                                {node.sublabel}
                              </div>
                            </div>
                          </div>

                          {/* ลูกศรชี้ขวาเชื่อมไปยังสิทธิ์ถัดไป */}
                          {!isLast && (
                            <ArrowRight
                              size={16}
                              className="text-emerald-400 shrink-0 stroke-[2.5]"
                            />
                          )}
                        </div>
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
            สิทธิ์ของคุณ:{" "}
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
