"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  BookOpen,
  ChevronDown,
  PlayCircle,
  Award,
  KeyRound,
  Building2,
  BarChart3,
  ShieldCheck,
  ArrowDown,
  Lightbulb,
} from "lucide-react";

export interface ManualModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ManualStep {
  title: string;
  description: string;
}

interface ManualTopic {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  steps: ManualStep[];
  tip: string;
}

const MANUAL_TOPICS: ManualTopic[] = [
  {
    id: "auth-and-profile",
    title: "1. การเข้าสู่ระบบ, ตั้งรหัสผ่านครั้งแรก และจัดการโปรไฟล์",
    subtitle: "ยังไม่มีรหัสผ่าน?, อีเมล/OTP/Microsoft 365 และบัตรพนักงานดิจิทัล",
    icon: <KeyRound size={18} />,
    steps: [
      {
        title: "ขั้นตอนที่ 1: พนักงานใหม่ที่ยังไม่มีรหัสผ่าน",
        description:
          "หากแอดมินสร้างบัญชีไว้ให้แล้วแต่ยังไม่เคยตั้งรหัสผ่าน ให้กดปุ่ม 'ยังไม่มีรหัสผ่าน?' ในช่องรหัสผ่าน กรอกอีเมลองค์กร ระบบจะส่งลิงก์ตั้งรหัสผ่านครั้งแรกไปยังอีเมลของคุณ",
      },
      {
        title: "ขั้นตอนที่ 2: เข้าสู่ระบบได้หลายช่องทาง",
        description:
          "เข้าสู่ระบบด้วยอีเมลและรหัสผ่าน, ขอรหัสยืนยัน OTP 6 หลักทางอีเมล หรือเข้าสู่ระบบด้วยบัญชี Microsoft 365 (Azure Entra ID) ขององค์กร",
      },
      {
        title: "ขั้นตอนที่ 3: แก้ไขข้อมูลส่วนตัวและเปลี่ยนรหัสผ่าน",
        description:
          "คลิกที่รูปโปรไฟล์มุมขวาบนหรือแถบด้านล่างของ Sidebar เพื่อเปิดหน้าต่างตั้งค่าโปรไฟล์แบบบัตรพนักงานดิจิทัล ดูสถิติการเรียน แก้ไขชื่อ หรือเปลี่ยนรหัสผ่านได้ทันที",
      },
    ],
    tip: "ลิงก์ตั้งรหัสผ่านครั้งแรกมีอายุ 30 นาที หากหมดอายุสามารถกดขอส่งลิงก์ใหม่ได้ตลอดเวลา",
  },
  {
    id: "learning-and-progress",
    title: "2. วิธีเข้าเรียนวิดีโอ & เอกสาร PDF (เรียนจบอัตโนมัติ 100%)",
    subtitle: "บันทึกเวลาเรียนอัตโนมัติ ป้องกันการข้าม และ Auto-Complete",
    icon: <PlayCircle size={18} />,
    steps: [
      {
        title: "ขั้นตอนที่ 1: เลือกคอร์สจากหน้าภาพรวมหรือสำรวจคอร์สเรียน",
        description:
          "เลือกหลักสูตรที่สนใจหรือได้รับมอบหมาย สามารถคลิกพลิกการ์ดเพื่อดูรายละเอียดบทเรียนก่อนเข้าสู่ห้องเรียนได้ทันที",
      },
      {
        title: "ขั้นตอนที่ 2: รับชมวิดีโอหรืออ่านเอกสาร PDF ตามมาตรฐาน",
        description:
          "บทเรียนวิดีโอจะบันทึกเวลาอัตโนมัติและป้องกันการกรอข้าม ส่วนบทเรียนเอกสาร PDF จะติดตามการอ่านทีละหน้าพร้อมระยะเวลาขั้นต่ำป้องกันการกดข้ามหน้า",
      },
      {
        title: "ขั้นตอนที่ 3: ทำเครื่องหมายเรียนจบอัตโนมัติ (✓ 100%)",
        description:
          "เมื่อดูวิดีโอหรืออ่านเอกสาร PDF ครบทุกหน้าถึง 100% ระบบจะบันทึกว่าเรียนจบบทเรียนนั้นให้อัตโนมัติ (Auto-Complete) โดยไม่ต้องกดปุ่มยืนยันเอง",
      },
      {
        title: "ขั้นตอนที่ 4: ดูรายละเอียดและแบบทดสอบใน 2 แท็บกระชับ",
        description:
          "ใต้หน้าจอบทเรียนแบ่งเป็น 2 แท็บอ่านง่ายคือ 'รายละเอียด' และ 'แบบทดสอบ' รองรับการดูเต็มจอทั้งบนคอมพิวเตอร์, Android และ iPhone",
      },
    ],
    tip: "สามารถสลับอุปกรณ์หรือปิดหน้าต่างแล้วกลับมาเรียนต่อจากวินาที/หน้าเอกสารเดิมได้ทันที",
  },
  {
    id: "quiz-and-certificate",
    title: "3. แบบทดสอบอัตโนมัติ (Auto-Popup Quiz) & ใบประกาศนียบัตร",
    subtitle: "เด้งแบบทดสอบทันทีเมื่อเรียนครบ 100% และพิมพ์ใบรับรองอย่างเป็นทางการ",
    icon: <Award size={18} />,
    steps: [
      {
        title: "ขั้นตอนที่ 1: เรียนครบทุกบทเรียน (100%)",
        description:
          "เมื่อเรียนจบครบทุกบทเรียนในคอร์ส (ทั้งวิดีโอและ PDF) ระบบจะปลดล็อกแบบทดสอบท้ายหลักสูตรให้อัตโนมัติ",
      },
      {
        title: "ขั้นตอนที่ 2: ทำข้อสอบผ่านหน้าต่าง Auto-Popup หรือแท็บแบบทดสอบ",
        description:
          "ระบบจะแสดงหน้าต่างแจ้งเตือนแบบทดสอบอัตโนมัติทันทีที่เรียนจบคอร์ส (หรือกดแท็บ 'แบบทดสอบ') รองรับข้อสอบแบบหลายข้อพร้อมตรวจคะแนนทันที",
      },
      {
        title: "ขั้นตอนที่ 3: สอบซ่อมได้หากยังไม่ผ่านเกณฑ์",
        description:
          "หลังส่งคำตอบ ระบบจะแสดงคะแนนและเปอร์เซ็นต์ที่ทำได้ หากยังไม่ผ่านเกณฑ์สามารถทบทวนบทเรียนและทำแบบทดสอบซ้ำได้",
      },
      {
        title: "ขั้นตอนที่ 4: กดรับและพิมพ์ใบประกาศนียบัตร",
        description:
          "เมื่อสอบผ่านแล้ว กดปุ่ม 'รับใบประกาศนียบัตร' ระบบจะพาไปยังหน้าใบประกาศนียบัตรจริงพร้อมเปิดใบรับรองแบบทางการให้สั่งพิมพ์หรือบันทึกเป็น PDF ได้ทันที",
      },
    ],
    tip: "ใบประกาศนียบัตรจะแสดงชื่อ-นามสกุล ชื่อหลักสูตร วันที่สำเร็จ และตราบริษัทให้อัตโนมัติ",
  },
  {
    id: "company-and-mobile",
    title: "4. การสลับบริษัท (Multi-Company) และการใช้งานบนมือถือ",
    subtitle: "รองรับการเข้าถึงหลายบริษัทตามสิทธิ์และใช้งานลื่นไหลทุกหน้าจอ",
    icon: <Building2 size={18} />,
    steps: [
      {
        title: "ขั้นตอนที่ 1: สลับบริษัทจากปุ่มฟันเฟืองมุมขวาบน",
        description:
          "คลิกไอคอนฟันเฟืองบน Navbar แล้วเลือก '1. บริษัท (Company)' ระบบจะแสดงเฉพาะรายชื่อบริษัทที่คุณได้รับสิทธิ์เข้าถึง (Super Admin เข้าได้ทุกบริษัท)",
      },
      {
        title: "ขั้นตอนที่ 2: ข้อมูลแยกตามบริษัท 100%",
        description:
          "เมื่อสลับบริษัท คลังหลักสูตร แบนเนอร์ ธีมสี และรายงานต่างๆ จะสลับเป็นข้อมูลเฉพาะบริษัทนั้นๆ โดยอัตโนมัติ",
      },
      {
        title: "ขั้นตอนที่ 3: ใช้งานสะดวกบนมือถือ (iOS / Android)",
        description:
          "เมนู Sidebar บนมือถือจะซ่อนไว้เป็นปุ่มแฮมเบอร์เกอร์และปิดอัตโนมัติหลังเลือกหน้า ไม่บังเนื้อหา และป้องกันหน้าจอซูมเองเวลาแตะพิมพ์บน iOS Safari",
      },
    ],
    tip: "หากต้องการสิทธิ์เข้าถึงบริษัทเพิ่มเติม สามารถแจ้งผู้ดูแลระบบเปิดสิทธิ์ให้ได้ทันทีในหน้ากำหนดสิทธิ์",
  },
  {
    id: "courses-and-reports",
    title: "5. การสร้างคอร์ส & รายงานผู้เรียน Export Excel 2 ชีต (ผู้จัดการเรียน / Admin)",
    subtitle: "จัดการหลักสูตรวิดีโอ/PDF และติดตามผลแยกบริษัทแบบละเอียด",
    icon: <BarChart3 size={18} />,
    steps: [
      {
        title: "ขั้นตอนที่ 1: สร้างและแก้ไขหลักสูตร (/admin/courses)",
        description:
          "ไปที่เมนู 'จัดการระบบ > จัดการหลักสูตร' เพื่อสร้างคอร์สใหม่ เลือกหมวดหมู่ อัปโหลดหน้าปก อัปโหลดไฟล์วิดีโอ MP4/WebM หรือเอกสาร PDF และตั้งชุดข้อสอบหลายข้อ",
      },
      {
        title: "ขั้นตอนที่ 2: ตรวจสอบรายงานผู้เรียน (/admin/reports)",
        description:
          "เปิดเมนู 'รายงานผู้เรียน' เพื่อดูความคืบหน้าและผลสอบเฉพาะบริษัทที่เลือกอยู่ 100% สามารถค้นหาด้วยชื่อ/ID EMP กรองตามคอร์ส หรือกรองตามสถานะสอบได้",
      },
      {
        title: "ขั้นตอนที่ 3: สลับมุมมองรายบุคคลและรายหลักสูตร",
        description:
          "ค่าเริ่มต้นจะจัดกลุ่มแบบ 'รายบุคคล (Group by Employee)' คลิกแสดงรายละเอียดแถวเพื่อดูคอร์สทั้งหมดของพนักงานคนนั้น หรือสลับเป็นมุมมอง 'รายหลักสูตร' ได้ทันที",
      },
      {
        title: "ขั้นตอนที่ 4: ดาวน์โหลดรายงาน Excel (.xlsx) 2 ชีต",
        description:
          "กดปุ่ม 'Export Excel' เพื่อดาวน์โหลดไฟล์ .xlsx ที่แยกมาให้ครบ 2 ชีต ได้แก่ ชีต 'สรุปรายบุคคล' และชีต 'ข้อมูลดิบ_รายคอร์ส' พร้อมนำไปทำ Pivot/สรุปงานต่อได้ทันที",
      },
    ],
    tip: "รายงานผู้เรียนจะแยกข้อมูลเฉพาะบริษัทที่กำลังเลือกอยู่ 100% เพื่อให้ข้อมูลแต่ละบริษัทไม่ปะปนกัน",
  },
  {
    id: "users-companies-permissions",
    title: "6. การจัดการผู้ใช้งาน, บริษัท และกำหนดสิทธิ์ Access Flow (Admin)",
    subtitle: "แยกหน้าที่ชัดเจนระหว่าง /admin/users, /admin/companies และ /admin/permissions",
    icon: <ShieldCheck size={18} />,
    steps: [
      {
        title: "ขั้นตอนที่ 1: จัดการบริษัทแบบ Dynamic (/admin/companies)",
        description:
          "เพิ่ม แก้ไข หรือตั้งค่าโลโก้ แบนเนอร์ และโทนสีของบริษัทในเครือ เมื่อเพิ่มบริษัทใหม่ ระบบจะอัปเดตตัวเลือกไปยังหน้ากำหนดสิทธิ์และตัวสลับบริษัทโดยอัตโนมัติ",
      },
      {
        title: "ขั้นตอนที่ 2: บริหารรายชื่อผู้ใช้งาน (/admin/users)",
        description:
          "ใช้สำหรับดูรายชื่อพนักงาน กรองตามบริษัท (แสดงป้ายบริษัทแบบ Read-Only และ +N หากเข้าได้หลายบริษัท), เพิ่มบัญชีใหม่, ซิงค์จาก Azure Entra ID และลบบัญชี",
      },
      {
        title: "ขั้นตอนที่ 3: กำหนดสิทธิ์เมนู 9 ขั้น & สิทธิ์บริษัท (/admin/permissions)",
        description:
          "เปิด-ปิดสิทธิ์เมนูแบบ Visual Flow (1 → 9), เปลี่ยนบทบาท (Role), กด Preset ด่วน (หรือเลือกหลายคนแบบ Bulk Action) และเปิด-ปิดสิทธิ์เข้าถึงบริษัทแบบคลิกเดียวบันทึกอัตโนมัติทันที",
      },
      {
        title: "ขั้นตอนที่ 4: กำหนดสิทธิ์คอร์สเรียนแบบ Visual Flow Chips",
        description:
          "ในแถบ '2. สิทธิ์เข้าถึงบริษัท' คลิกปุ่ม 'สิทธิ์คอร์สเรียน' ด้านขวาเพื่อเปิดหน้าต่างปุ่ม Pill คอร์สเรียน ค้นหา/กรองตามบริษัท กด 'เปิดทุกคอร์ส / ปิดทั้งหมด' หรือคลิกสลับรายคอร์สแบบบันทึกอัตโนมัติทันที",
      },
    ],
    tip: "ทุกสิทธิ์ที่เปิด-ปิดในหน้า /admin/permissions จะมีผลกับเมนู Sidebar และระบบล็อก URL ตรงทันทีที่กดโดยไม่ต้องกดปุ่มบันทึก",
  },
];

export default function ManualModal({ isOpen, onClose }: ManualModalProps) {
  const [openTopicId, setOpenTopicId] = useState<string>(MANUAL_TOPICS[0].id);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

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

  const toggleTopic = (id: string) => {
    setOpenTopicId((prev) => (prev === id ? "" : id));
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-modal-title"
    >
      <div
        className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-slate-100 flex flex-col max-h-[86vh] overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <BookOpen size={20} className="text-emerald-200" />
            </div>
            <div className="min-w-0">
              <h3
                id="manual-modal-title"
                className="text-base sm:text-lg font-extrabold text-white truncate m-0"
              >
                คู่มือการใช้งานระบบ (User Manual)
              </h3>
              <p className="text-xs text-emerald-100/80 truncate m-0">
                อัปเดตล่าสุดครบทุกฟีเจอร์ — คลิกหัวข้อเพื่อดูขั้นตอนทีละสเตป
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

        {/* 2. Body: Accordion Topics พร้อม Vertical Stepper ด้านใน */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
          {MANUAL_TOPICS.map((topic) => {
            const isExpanded = openTopicId === topic.id;
            return (
              <div
                key={topic.id}
                className={`rounded-xl border transition-all overflow-hidden ${
                  isExpanded
                    ? "border-emerald-300 bg-emerald-50/30 shadow-xs"
                    : "border-slate-200/90 bg-white hover:border-slate-300"
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleTopic(topic.id)}
                  aria-expanded={isExpanded}
                  className="w-full flex items-center justify-between gap-3 p-3.5 text-left cursor-pointer bg-transparent"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        isExpanded
                          ? "bg-emerald-700 text-white shadow-2xs"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {topic.icon}
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate m-0">
                        {topic.title}
                      </h4>
                      <p className="text-[11px] text-slate-500 truncate m-0">
                        {topic.subtitle}
                      </p>
                    </div>
                  </div>

                  <ChevronDown
                    size={17}
                    className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                      isExpanded ? "rotate-180 text-emerald-700" : ""
                    }`}
                  />
                </button>

                {isExpanded && (
                  <div className="px-4 pb-4 pt-3 border-t border-emerald-100/80 bg-white">
                    {/* Vertical Stepper */}
                    <div className="flex flex-col">
                      {topic.steps.map((step, index) => {
                        const isLast = index === topic.steps.length - 1;
                        return (
                          <div
                            key={index}
                            className="flex items-start gap-3"
                          >
                            {/* ฝั่งซ้าย: วงกลมตัวเลข และ ลูกศรชี้ลง */}
                            <div className="flex flex-col items-center shrink-0">
                              <div className="w-7 h-7 rounded-full bg-emerald-700 flex items-center justify-center text-white font-bold text-xs shadow-sm ring-4 ring-emerald-50">
                                {index + 1}
                              </div>

                              {!isLast && (
                                <div className="flex flex-col items-center my-1 text-emerald-400">
                                  <div className="w-0.5 h-3 bg-emerald-200 rounded-full" />
                                  <ArrowDown size={14} className="-mt-1 stroke-[2.5]" />
                                </div>
                              )}
                            </div>

                            {/* ฝั่งขวา: หัวข้อและคำอธิบายขั้นตอน */}
                            <div
                              className={`flex-1 min-w-0 pt-0.5 ${
                                !isLast ? "pb-3.5" : "pb-1"
                              }`}
                            >
                              <h5 className="font-bold text-slate-900 text-xs sm:text-sm m-0 leading-snug">
                                {step.title}
                              </h5>
                              <p className="text-xs text-slate-600 leading-relaxed mt-0.5 mb-0">
                                {step.description}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* กล่องเคล็ดลับด้านล่าง (Tip Box) */}
                    <div className="mt-3 p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-xs text-emerald-900">
                      <Lightbulb
                        size={16}
                        className="text-emerald-600 shrink-0 mt-0.5"
                      />
                      <div>
                        <strong className="font-bold text-emerald-800">
                          เคล็ดลับ:{" "}
                        </strong>
                        <span>{topic.tip}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 3. Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            AGE Group Academy · Enterprise E-Learning
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
          >
            ปิดคู่มือ
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
