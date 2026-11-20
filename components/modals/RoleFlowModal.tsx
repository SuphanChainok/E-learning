"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Compass,
  PlayCircle,
  ClipboardCheck,
  Award,
  LayoutDashboard,
  Video,
  FileQuestion,
  BarChart3,
  Building2,
  ShieldCheck,
  Layers,
  Activity,
  GitBranch,
  GraduationCap,
  Briefcase,
  Crown,
} from "lucide-react";
import { type PrimaryRole, normalizeRole } from "../../lib/types";

export interface RoleFlowModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole?: string | null;
}

interface FlowStep {
  step: number;
  title: string;
  description: string;
  highlight: string;
  icon: React.ReactNode;
}

const ROLE_FLOWS: Record<
  PrimaryRole,
  {
    label: string;
    enLabel: string;
    badge: string;
    summary: string;
    steps: FlowStep[];
  }
> = {
  employee: {
    label: "ผู้เข้าอบรม",
    enLabel: "Learner",
    badge: "สำหรับการเรียนรู้และพัฒนาทักษะ",
    summary:
      "ขั้นตอนการเข้าเรียนตั้งแต่วันแรกจนถึงการสอบรับใบประกาศนียบัตรรับรองผลของบริษัท",
    steps: [
      {
        step: 1,
        title: "สำรวจและเลือกคอร์สเรียน",
        description:
          "เลือกหลักสูตรที่ได้รับมอบหมายหรือสนใจจากหน้าคลังคอร์สเรียน สามารถคลิกพลิกการ์ดเพื่อดูสารบัญบทเรียนล่วงหน้าได้",
        highlight: "เมนู: ภาพรวมของฉัน / สำรวจคอร์สเรียน",
        icon: <Compass size={17} />,
      },
      {
        step: 2,
        title: "รับชมวิดีโอให้ครบตามเกณฑ์",
        description:
          "รับชมวิดีโอแต่ละบทเรียนจนครบ 100% ระบบจะบันทึกเวลาเรียนแบบเรียลไทม์อัตโนมัติ สามารถกลับมาเรียนต่อจากจุดเดิมได้ตลอดเวลา",
        highlight: "ระบบป้องกันการกดข้ามหากยังดูไม่จบ",
        icon: <PlayCircle size={17} />,
      },
      {
        step: 3,
        title: "ทำแบบทดสอบประเมินผล",
        description:
          "เมื่อเรียนครบทุกบทเรียนในหลักสูตร (100%) แท็บ 'แบบทดสอบ' จะปลดล็อกอัตโนมัติ ให้เลือกคำตอบที่ถูกต้องเพื่อส่งประเมินผล",
        highlight: "ปลดล็อกเมื่อเรียนครบทุกบทเรียน",
        icon: <ClipboardCheck size={17} />,
      },
      {
        step: 4,
        title: "ดาวน์โหลดใบประกาศนียบัตร",
        description:
          "เมื่อผ่านแบบทดสอบ ระบบจะออกใบประกาศนียบัตรอิเล็กทรอนิกส์ประจำบริษัทให้ทันที สามารถเปิดดูหรือสั่งพิมพ์เก็บไว้ได้",
        highlight: "เมนู: ใบประกาศนียบัตร",
        icon: <Award size={17} />,
      },
    ],
  },
  manager: {
    label: "ผู้จัดการ",
    enLabel: "Manager",
    badge: "สำหรับบริหารหลักสูตรภายในบริษัท",
    summary:
      "ขั้นตอนการสร้างเนื้อหา อัปโหลดสื่อการสอน และติดตามผลการเรียนรู้ของพนักงานในสังกัดบริษัทตนเอง",
    steps: [
      {
        step: 1,
        title: "เข้าเมนูจัดการระบบ",
        description:
          "เข้าสู่พื้นที่สำหรับผู้จัดการเรียน เพื่อดูรายการหลักสูตรทั้งหมดและรายชื่อผู้เข้าอบรมที่อยู่ในสังกัดบริษัทของคุณ",
        highlight: "เมนู: จัดการระบบ",
        icon: <LayoutDashboard size={17} />,
      },
      {
        step: 2,
        title: "สร้าง/แก้ไขหลักสูตรและอัปโหลดวิดีโอของบริษัท",
        description:
          "กดปุ่ม 'เพิ่มคอร์สใหม่' กำหนดชื่อ หมวดหมู่ รูปหน้าปก และอัปโหลดไฟล์วิดีโอ (MP4/WebM) ซึ่งจะผูกกับบริษัทของคุณโดยอัตโนมัติ",
        highlight: "ระบบตรวจจับความยาววิดีโอให้อัตโนมัติ",
        icon: <Video size={17} />,
      },
      {
        step: 3,
        title: "ตั้งค่าแบบทดสอบวัดผล",
        description:
          "กำหนดคำถามท้ายหลักสูตร ตัวเลือกคำตอบ และระบุข้อที่ถูกต้อง เพื่อใช้เป็นเกณฑ์ตัดสินการมอบใบประกาศนียบัตร",
        highlight: "สร้างชุดคำถามมาตรฐานได้ในคลิกเดียว",
        icon: <FileQuestion size={17} />,
      },
      {
        step: 4,
        title: "ติดตามความคืบหน้าผู้เข้าอบรม",
        description:
          "ตรวจสอบสถานะการเรียนและจำนวนคอร์สที่ผ่านของพนักงานในสังกัด พร้อมส่งออกรายงานเป็นไฟล์ CSV เพื่อสรุปผล",
        highlight: "เมนู: รายชื่อผู้ใช้งาน / ส่งออกรายงาน",
        icon: <BarChart3 size={17} />,
      },
    ],
  },
  admin: {
    label: "ผู้ดูแลระบบ",
    enLabel: "Admin",
    badge: "สิทธิ์สูงสุดระดับองค์กร (Multi-Company)",
    summary:
      "ขั้นตอนการบริหารจัดการโครงสร้างบริษัทในเครือ กำหนดสิทธิ์ผู้ใช้งาน และควบคุมหลักสูตรข้ามบริษัททั้งระบบ",
    steps: [
      {
        step: 1,
        title: "สร้างและตั้งค่าบริษัท (Multi-Company)",
        description:
          "เพิ่มหรือแก้ไขข้อมูลบริษัทในเครือ (เช่น AGE, ABM, AAG+ หรือบริษัทใหม่) ตั้งค่าโลโก้ แบนเนอร์ และธีมสีประจำองค์กร",
        highlight: "เมนู: จัดการบริษัท (/admin/companies)",
        icon: <Building2 size={17} />,
      },
      {
        step: 2,
        title: "กำหนดสิทธิ์ผู้ใช้งาน (RBAC / ซิงค์ Entra ID)",
        description:
          "เพิ่มผู้ใช้งานใหม่ ปรับเปลี่ยนบทบาท (Learner / Manager / Admin) กำหนดสิทธิ์การเข้าถึงคอร์ส หรือซิงค์จาก Microsoft 365",
        highlight: "เมนู: รายชื่อผู้ใช้งาน & จัดการสิทธิ์",
        icon: <ShieldCheck size={17} />,
      },
      {
        step: 3,
        title: "จัดการคอร์สข้ามบริษัท",
        description:
          "สลับบริษัทผ่านเมนูฟันเฟืองบน Navbar เพื่อตรวจสอบ สร้าง แก้ไข หรือลบหลักสูตรของทุกบริษัทในเครือได้โดยไม่มีข้อจำกัด",
        highlight: "รองรับการสลับดูข้อมูลได้ทุกบริษัท",
        icon: <Layers size={17} />,
      },
      {
        step: 4,
        title: "ตรวจสอบภาพรวมทั้งระบบ",
        description:
          "ติดตามสถิติจำนวนผู้ใช้งาน จำนวนหลักสูตร และผลสัมฤทธิ์การอบรมของทุกบริษัทรวมถึงส่งออกรายงานระดับผู้บริหาร",
        highlight: "แดชบอร์ดผู้ดูแลระบบสูงสุด",
        icon: <Activity size={17} />,
      },
    ],
  },
};

export default function RoleFlowModal({
  isOpen,
  onClose,
  userRole,
}: RoleFlowModalProps) {
  const defaultRole = normalizeRole(userRole);
  const [activeRole, setActiveRole] = useState<PrimaryRole>(defaultRole);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // อัปเดตแท็บเริ่มต้นให้ตรงกับ Role ของผู้ใช้เมื่อเปิด Modal
  useEffect(() => {
    if (isOpen) {
      setActiveRole(normalizeRole(userRole));
    }
  }, [isOpen, userRole]);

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

  const currentFlow = ROLE_FLOWS[activeRole];

  const ROLE_TABS: { id: PrimaryRole; label: string; sub: string; icon: React.ReactNode }[] = [
    {
      id: "employee",
      label: "ผู้เข้าอบรม",
      sub: "Learner",
      icon: <GraduationCap size={15} />,
    },
    {
      id: "manager",
      label: "ผู้จัดการ",
      sub: "Manager",
      icon: <Briefcase size={15} />,
    },
    {
      id: "admin",
      label: "ผู้ดูแลระบบ",
      sub: "Admin",
      icon: <Crown size={15} />,
    },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-flow-modal-title"
    >
      <div
        className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-100 flex flex-col max-h-[85vh] overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <GitBranch size={20} className="text-emerald-200" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3
                  id="role-flow-modal-title"
                  className="text-base sm:text-lg font-extrabold text-white truncate m-0"
                >
                  ขั้นตอนการทำงานตามสิทธิ์ (Role Flow)
                </h3>
              </div>
              <p className="text-xs text-emerald-100/80 truncate m-0">
                เลือกดูลำดับขั้นตอนการใช้งานแยกตามบทบาทในระบบ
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

        {/* 2. Horizontal Tabs สำหรับสลับดูแต่ละ Role */}
        <div className="p-2.5 bg-slate-50 border-b border-slate-200/80 shrink-0">
          <div className="grid grid-cols-3 gap-1.5">
            {ROLE_TABS.map((tab) => {
              const isActive = activeRole === tab.id;
              const isCurrentUserRole = defaultRole === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveRole(tab.id)}
                  className={`relative flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? "bg-emerald-700 text-white shadow-sm"
                      : "bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200/70"
                  }`}
                >
                  {tab.icon}
                  <span className="truncate">{tab.label}</span>
                  {isCurrentUserRole && (
                    <span
                      className={`text-[9px] px-1.5 py-0.2 rounded-full font-extrabold ${
                        isActive
                          ? "bg-amber-400 text-slate-950"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      สิทธิ์ของคุณ
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Body: Vertical Stepper / Timeline (Scrollable) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* กล่องสรุปบทบาท */}
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70 flex items-start justify-between gap-3">
            <div>
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-100/90 px-2.5 py-0.5 rounded-full mb-1">
                {currentFlow.label} ({currentFlow.enLabel}) · {currentFlow.badge}
              </span>
              <p className="text-xs text-slate-600 leading-relaxed m-0">
                {currentFlow.summary}
              </p>
            </div>
          </div>

          {/* Vertical Timeline */}
          <div className="relative pl-1">
            {currentFlow.steps.map((item, idx) => {
              const isLast = idx === currentFlow.steps.length - 1;
              return (
                <div key={item.step} className="relative flex items-start gap-3.5 pb-5 last:pb-1">
                  {/* เส้นเชื่อมแนวตั้ง */}
                  {!isLast && (
                    <div
                      aria-hidden="true"
                      className="absolute left-4 top-9 bottom-0 w-0.5 bg-gradient-to-b from-emerald-500 to-emerald-200"
                    />
                  )}

                  {/* วงกลมตัวเลข 1, 2, 3, 4 */}
                  <div className="relative z-10 w-8 h-8 rounded-full bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center shrink-0 shadow-sm ring-4 ring-emerald-50">
                    {item.step}
                  </div>

                  {/* การ์ดเนื้อหาแต่ละขั้นตอน */}
                  <div className="flex-1 min-w-0 bg-white border border-slate-200/90 hover:border-emerald-300 rounded-xl p-3.5 shadow-2xs transition-colors">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="w-6 h-6 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                        {item.icon}
                      </span>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900 m-0">
                        {item.title}
                      </h4>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed m-0">
                      {item.description}
                    </p>
                    <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50/80 px-2.5 py-0.5 rounded-md">
                      <span>• {item.highlight}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 4. Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            สถานะปัจจุบันของคุณ:{" "}
            <strong className="text-emerald-800">
              {ROLE_FLOWS[defaultRole].label} ({ROLE_FLOWS[defaultRole].enLabel})
            </strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
          >
            เข้าใจแล้ว
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
