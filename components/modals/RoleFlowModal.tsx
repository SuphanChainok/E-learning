"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  KeyRound,
  Compass,
  PlayCircle,
  ClipboardCheck,
  Award,
  LayoutDashboard,
  Video,
  FileQuestion,
  BarChart3,
  FileSpreadsheet,
  Building2,
  Users,
  ShieldCheck,
  Layers,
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
      "ลำดับการใช้งานครบวงจรตั้งแต่ตั้งรหัสผ่านครั้งแรก เรียนวิดีโอ/PDF จนครบ 100% ทำข้อสอบอัตโนมัติ และรับใบประกาศนียบัตร",
    steps: [
      {
        step: 1,
        title: "เข้าสู่ระบบหรือตั้งรหัสผ่านครั้งแรก",
        description:
          "ล็อกอินด้วยอีเมล+รหัสผ่าน, OTP 6 หลัก หรือ Microsoft 365 หากเพิ่งเริ่มต้นใช้งานให้กดปุ่ม 'ยังไม่มีรหัสผ่าน?' เพื่อรับลิงก์ตั้งรหัสผ่านทางอีเมล",
        highlight: "รองรับปุ่ม 'ยังไม่มีรหัสผ่าน?' & ตั้งค่าโปรไฟล์บัตรพนักงาน",
        icon: <KeyRound size={17} />,
      },
      {
        step: 2,
        title: "สำรวจและเลือกคอร์สเรียนในบริษัท",
        description:
          "เลือกคอร์สจากหน้าภาพรวมหรือสำรวจคอร์สเรียน หากได้รับสิทธิ์หลายบริษัทสามารถสลับบริษัทผ่านปุ่มฟันเฟืองมุมขวาบนได้ทันที",
        highlight: "เมนู: ภาพรวมของฉัน / สำรวจคอร์สเรียน / การเรียนรู้ของฉัน",
        icon: <Compass size={17} />,
      },
      {
        step: 3,
        title: "เรียนวิดีโอ & อ่านเอกสาร PDF (Auto-Complete 100%)",
        description:
          "รับชมวิดีโอหรืออ่านเอกสาร PDF ทีละหน้าให้ครบ 100% ระบบจะบันทึกความคืบหน้าและทำเครื่องหมายเรียนจบ (✓ 100%) ให้อัตโนมัติทันที",
        highlight: "ป้องกันการกรอข้ามวิดีโอ & ป้องกันการข้ามหน้า PDF",
        icon: <PlayCircle size={17} />,
      },
      {
        step: 4,
        title: "ทำแบบทดสอบวัดผล (Auto-Popup Quiz)",
        description:
          "เมื่อเรียนครบทุกบทเรียน ระบบจะเด้งหน้าต่างแบบทดสอบอัตโนมัติ (หรือเปิดผ่านแท็บ 'แบบทดสอบ') รองรับข้อสอบหลายข้อและทำซ้ำได้หากยังไม่ผ่านเกณฑ์",
        highlight: "หน้าห้องเรียน 2 แท็บกระชับ: รายละเอียด & แบบทดสอบ",
        icon: <ClipboardCheck size={17} />,
      },
      {
        step: 5,
        title: "รับและพิมพ์ใบประกาศนียบัตร",
        description:
          "เมื่อสอบผ่านแล้ว กดปุ่ม 'รับใบประกาศนียบัตร' เพื่อเข้าสู่หน้าใบประกาศนียบัตรจริงและเปิดใบรับรองแบบทางการสำหรับสั่งพิมพ์หรือบันทึกเป็น PDF",
        highlight: "เมนู: ใบประกาศนียบัตร",
        icon: <Award size={17} />,
      },
    ],
  },
  manager: {
    label: "ผู้จัดการเรียน",
    enLabel: "Instructor / Manager",
    badge: "สำหรับสร้างคอร์สและติดตามผลในบริษัท",
    summary:
      "ขั้นตอนการสร้างหลักสูตรวิดีโอ/PDF ตั้งชุดแบบทดสอบ ตรวจสอบรายงานผู้เรียนแยกบริษัท 100% และส่งออกไฟล์ Excel 2 ชีต",
    steps: [
      {
        step: 1,
        title: "เข้าเมนูจัดการหลักสูตร",
        description:
          "เปิดเมนู 'จัดการระบบ > จัดการหลักสูตร' เพื่อตรวจสอบคอร์สทั้งหมดภายในบริษัทที่คุณได้รับสิทธิ์ดูแล",
        highlight: "เมนู: จัดการหลักสูตร (/admin/courses)",
        icon: <LayoutDashboard size={17} />,
      },
      {
        step: 2,
        title: "สร้างคอร์ส อัปโหลดวิดีโอ & เอกสาร PDF",
        description:
          "กดสร้างคอร์สใหม่ กำหนดหมวดหมู่ อัปโหลดรูปหน้าปก และเพิ่มบทเรียนได้ทั้งคลิปวิดีโอ (MP4/WebM) หรือไฟล์เอกสาร PDF",
        highlight: "ตรวจจับความยาววิดีโอและจำนวนหน้า PDF อัตโนมัติ",
        icon: <Video size={17} />,
      },
      {
        step: 3,
        title: "ตั้งชุดแบบทดสอบหลายข้อและเกณฑ์ผ่าน",
        description:
          "สร้างชุดคำถามท้ายหลักสูตรได้หลายข้อ กำหนดตัวเลือกและเฉลย เพื่อให้ระบบตรวจคะแนนและออกใบประกาศนียบัตรให้อัตโนมัติ",
        highlight: "รองรับ Multi-Question Quiz & เด้งสอบอัตโนมัติเมื่อจบคอร์ส",
        icon: <FileQuestion size={17} />,
      },
      {
        step: 4,
        title: "ตรวจรายงานผู้เรียนแยกบริษัท 100%",
        description:
          "เปิดหน้า 'รายงานผู้เรียน' ดูความคืบหน้าและผลสอบแบบจัดกลุ่มรายบุคคล (คลิกแสดงข้อมูลรายคอร์สได้) หรือสลับดูแบบรายหลักสูตร พร้อมตัวกรองครบถ้วน",
        highlight: "เมนู: รายงานผู้เรียน (/admin/reports)",
        icon: <BarChart3 size={17} />,
      },
      {
        step: 5,
        title: "ส่งออกรายงาน Excel (.xlsx) 2 ชีต",
        description:
          "คลิกปุ่ม 'Export Excel' เพื่อดาวน์โหลดไฟล์ Excel 2 ชีต ได้แก่ ชีต 'สรุปรายบุคคล' และชีต 'ข้อมูลดิบ_รายคอร์ส' เฉพาะข้อมูลบริษัทที่เลือก",
        highlight: "พร้อมตัวเลขและวันที่จัดรูปแบบสำหรับทำ Pivot/รายงาน",
        icon: <FileSpreadsheet size={17} />,
      },
    ],
  },
  admin: {
    label: "ผู้ดูแลระบบ",
    enLabel: "Admin / Super Admin",
    badge: "สิทธิ์สูงสุดระดับองค์กร (Multi-Company)",
    summary:
      "ขั้นตอนบริหารโครงสร้างบริษัท รายชื่อพนักงาน กำหนดสิทธิ์เมนู/บริษัท/คอร์สแบบ Real-time และดูแลหลักสูตรกับรายงานทั้งเครือ",
    steps: [
      {
        step: 1,
        title: "สร้างและตั้งค่าบริษัทแบบ Dynamic",
        description:
          "เพิ่มหรือแก้ไขบริษัทในเครือ (เช่น AGE, AAG+, ABM หรือบริษัทใหม่) ตั้งค่าโลโก้ แบนเนอร์ และธีมสี โดยบริษัทใหม่จะซิงค์ไปยังหน้ากำหนดสิทธิ์อัตโนมัติ",
        highlight: "เมนู: จัดการบริษัท (/admin/companies)",
        icon: <Building2 size={17} />,
      },
      {
        step: 2,
        title: "บริหารรายชื่อผู้ใช้งาน & ซิงค์ Entra ID",
        description:
          "ตรวจสอบรายชื่อพนักงานกรองตามบริษัท เพิ่มบัญชีผู้ใช้ใหม่ ซิงค์บุคลากรจาก Microsoft 365 (Azure Entra ID) ดูจำนวนคอร์สที่ผ่าน และลบบัญชี",
        highlight: "เมนู: รายชื่อผู้ใช้งาน (/admin/users)",
        icon: <Users size={17} />,
      },
      {
        step: 3,
        title: "กำหนดสิทธิ์เมนู 9 ขั้น, บริษัท & คอร์ส (Auto-Save)",
        description:
          "เปิด-ปิดสิทธิ์เมนู 1 → 9, เปลี่ยนบทบาท (Role), กด Preset ด่วน/Bulk Action, เปิดสิทธิ์เข้าถึงหลายบริษัท และกำหนดคอร์สที่เข้าถึงรายบุคคล บันทึกทันทีที่คลิก",
        highlight: "เมนู: กำหนดสิทธิ์การใช้งาน (/admin/permissions)",
        icon: <ShieldCheck size={17} />,
      },
      {
        step: 4,
        title: "จัดการหลักสูตรข้ามบริษัททั้งเครือ",
        description:
          "สลับบริษัทผ่านเมนูฟันเฟืองบน Navbar เพื่อสร้าง แก้ไข หรือลบหลักสูตรวิดีโอ/PDF และแบบทดสอบของทุกบริษัทที่มีสิทธิ์ได้ทันที",
        highlight: "เมนู: จัดการหลักสูตร (/admin/courses)",
        icon: <Layers size={17} />,
      },
      {
        step: 5,
        title: "ตรวจสอบรายงานผู้เรียน & Export Excel 2 ชีต",
        description:
          "ติดตามสถิติและผลสัมฤทธิ์การอบรมของพนักงานแต่ละบริษัทแบบแยกข้อมูล 100% พร้อมดาวน์โหลดไฟล์ Excel 2 ชีตสำหรับผู้บริหาร",
        highlight: "เมนู: รายงานผู้เรียน (/admin/reports)",
        icon: <FileSpreadsheet size={17} />,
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
      label: "ผู้จัดการเรียน",
      sub: "Instructor",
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
        className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-slate-100 flex flex-col max-h-[86vh] overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <GitBranch size={20} className="text-emerald-200" />
            </div>
            <div className="min-w-0">
              <h3
                id="role-flow-modal-title"
                className="text-base sm:text-lg font-extrabold text-white truncate m-0"
              >
                ขั้นตอนการทำงานตามสิทธิ์ (Role Flow)
              </h3>
              <p className="text-xs text-emerald-100/80 truncate m-0">
                เลือกดูลำดับขั้นตอนการทำงานแยกตามบทบาทในระบบปัจจุบัน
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
                      : "bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-800 ring-1 ring-inset ring-slate-200/80"
                  }`}
                >
                  {tab.icon}
                  <span className="truncate">{tab.label}</span>
                  {isCurrentUserRole && (
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded-full font-extrabold leading-none ${
                        isActive
                          ? "bg-amber-400 text-slate-950"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      ของคุณ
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
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
            <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-100/90 px-2.5 py-0.5 rounded-full mb-1">
              {currentFlow.label} ({currentFlow.enLabel}) · {currentFlow.badge}
            </span>
            <p className="text-xs text-slate-600 leading-relaxed m-0">
              {currentFlow.summary}
            </p>
          </div>

          {/* Vertical Timeline */}
          <div className="relative pl-1">
            {currentFlow.steps.map((item, idx) => {
              const isLast = idx === currentFlow.steps.length - 1;
              return (
                <div key={item.step} className="relative flex items-start gap-3.5 pb-4 last:pb-1">
                  {/* เส้นเชื่อมแนวตั้ง */}
                  {!isLast && (
                    <div
                      aria-hidden="true"
                      className="absolute left-4 top-9 bottom-0 w-0.5 bg-gradient-to-b from-emerald-500 to-emerald-200"
                    />
                  )}

                  {/* วงกลมตัวเลข */}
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
