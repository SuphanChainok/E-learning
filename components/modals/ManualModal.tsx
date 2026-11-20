"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  BookOpen,
  ChevronDown,
  PlayCircle,
  Award,
  PenLine,
  Maximize,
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
    id: "learning-and-progress",
    title: "1. วิธีเข้าเรียนและระบบบันทึกเวลาอัตโนมัติ",
    subtitle: "การเลือกคอร์ส การพลิกการ์ด 3D และการจดจำเวลาเรียน",
    icon: <PlayCircle size={18} />,
    steps: [
      {
        title: "ขั้นตอนที่ 1: เลือกและเปิดสารบัญบทเรียน",
        description:
          "คลิกที่ตัวการ์ดคอร์สเรียนเพื่อพลิกดูสารบัญบทเรียนด้านหลัง (3D Flip Card) และคลิกเลือกตอนที่ต้องการรับชมได้ทันที",
      },
      {
        title: "ขั้นตอนที่ 2: รับชมวิดีโอและบันทึกเวลาอัตโนมัติ",
        description:
          "ระหว่างรับชมวิดีโอ ระบบจะบันทึกความคืบหน้าแบบเรียลไทม์ทุกๆ 5 วินาที โดยไม่ต้องกดปุ่มบันทึกเอง",
      },
      {
        title: "ขั้นตอนที่ 3: เรียนรู้ตามลำดับมาตรฐาน",
        description:
          "ระบบป้องกันการกรอข้ามไปข้างหน้าเกินจุดที่เคยรับชมแล้ว เพื่อให้การเรียนรู้ครบถ้วนตามมาตรฐานหลักสูตร",
      },
      {
        title: "ขั้นตอนที่ 4: ยืนยันการเรียนจบบทเรียน",
        description:
          "เมื่อรับชมวิดีโอครบ 100% ปุ่ม 'ทำเครื่องหมายว่าเรียนจบ / ไปบทถัดไป' จะเปิดให้กดเพื่อสะสมความก้าวหน้า",
      },
    ],
    tip: "คุณสามารถสลับอุปกรณ์หรือปิดหน้าต่างแล้วกลับมาดูต่อจากวินาทีเดิมได้ทันที",
  },
  {
    id: "quiz-and-certificate",
    title: "2. เงื่อนไขการปลดล็อกแบบทดสอบและรับใบประกาศฯ",
    subtitle: "การประเมินผลท้ายหลักสูตรและการดาวน์โหลดใบรับรอง",
    icon: <Award size={18} />,
    steps: [
      {
        title: "ขั้นตอนที่ 1: เรียนให้ครบทุกบทเรียน (100%)",
        description:
          "แบบทดสอบท้ายคอร์ส (Final Knowledge Check) จะถูกล็อกไว้จนกว่าคุณจะเรียนจบครบทุกบทเรียนในคอร์สนั้น",
      },
      {
        title: "ขั้นตอนที่ 2: เปิดแท็บแบบทดสอบ",
        description:
          "เมื่อความคืบหน้าของคอร์สครบ 100% ให้เลือกแท็บ 'แบบทดสอบ' ใต้หน้าจอวิดีโอเพื่อเริ่มทำข้อสอบวัดผล",
      },
      {
        title: "ขั้นตอนที่ 3: ส่งคำตอบประเมินผล",
        description:
          "เลือกคำตอบที่ถูกต้องแล้วกดส่งคำตอบ หากยังไม่ผ่านเกณฑ์สามารถทบทวนเนื้อหาและทำซ้ำได้ไม่จำกัดจำนวนครั้ง",
      },
      {
        title: "ขั้นตอนที่ 4: รับและพิมพ์ใบประกาศนียบัตร",
        description:
          "เมื่อสอบผ่านแล้ว สามารถเปิดดูหรือสั่งพิมพ์ใบประกาศนียบัตรได้จากแท็บ 'ใบประกาศ' หรือเมนู 'ใบประกาศนียบัตร'",
      },
    ],
    tip: "ใบประกาศนียบัตรจะแสดงชื่อของคุณ ชื่อหลักสูตร และตราประจำบริษัทโดยอัตโนมัติ",
  },
  {
    id: "notes-and-company",
    title: "3. การใช้งานบันทึกช่วยจำและการสลับบริษัท",
    subtitle: "สมุดโน้ตส่วนตัวและการทำงานแบบ Multi-Company",
    icon: <PenLine size={18} />,
    steps: [
      {
        title: "ขั้นตอนที่ 1: เปิดแท็บบันทึกย่อในห้องเรียน",
        description:
          "ในหน้าห้องเรียน เลือกแท็บ 'บันทึกย่อ' ใต้เครื่องเล่นวิดีโอ เพื่อเปิดสมุดโน้ตประจำบทเรียนนั้นๆ",
      },
      {
        title: "ขั้นตอนที่ 2: จดสรุปและใช้ปุ่มแท็กด่วน",
        description:
          "กดปุ่มแท็กด่วน (#ประเด็นสำคัญ, #นำไปใช้, #ทบทวน) หรือพิมพ์สรุปเนื้อหา ระบบจะบันทึกข้อมูลลงเครื่องอัตโนมัติ",
      },
      {
        title: "ขั้นตอนที่ 3: คัดลอกโน้ตไปใช้งาน",
        description:
          "กดปุ่ม 'คัดลอกโน้ต' มุมขวาล่างของกล่องข้อความ เพื่อนำเนื้อหาที่จดไว้ไปใช้สรุปงานต่อได้ทันที",
      },
      {
        title: "ขั้นตอนที่ 4: สลับบริบทบริษัท (Multi-Company)",
        description:
          "กดที่ปุ่มฟันเฟืองมุมขวาบน แล้วเลือกเมนู '1. บริษัท (Company)' เพื่อสลับดูหลักสูตรของบริษัทในเครือตามสิทธิ์ของคุณ",
      },
    ],
    tip: "เมื่อสลับบริษัท รายการคอร์สเรียนและแบนเนอร์จะปรับเปลี่ยนตามบริษัทที่เลือกแบบอัตโนมัติ",
  },
  {
    id: "mobile-and-fullscreen",
    title: "4. การใช้งานบนมือถือและการดูวิดีโอเต็มจอ",
    subtitle: "รองรับ iOS Safari, Android และแท็บเล็ตอย่างสมบูรณ์",
    icon: <Maximize size={18} />,
    steps: [
      {
        title: "ขั้นตอนที่ 1: เลือกเมนูผ่านแถบ Tabs แนวนอน",
        description:
          "ปัดซ้าย-ขวาที่แถบแท็บใต้หน้าจอวิดีโอ (รายละเอียด, เนื้อหา, แบบทดสอบ, บันทึกย่อ, ใบประกาศ) โดยไม่ต้องเลื่อนหน้าจอยาว",
      },
      {
        title: "ขั้นตอนที่ 2: แตะหน้าจอเพื่อเรียกแถบควบคุม",
        description:
          "แตะที่วิดีโอ 1 ครั้งเพื่อแสดงปุ่มเล่น/หยุด ปุ่มย้อนกลับ 10 วินาที และแถบจะซ่อนอัตโนมัติหลังไม่ใช้งาน 5 วินาที",
      },
      {
        title: "ขั้นตอนที่ 3: กดปุ่มขยายเต็มจอ (Fullscreen)",
        description:
          "กดไอคอนขยายเต็มจอมุมขวาล่างของวิดีโอ รองรับการแสดงผลเต็มจอทั้งบนคอมพิวเตอร์, Android และ iPhone (iOS Safari)",
      },
    ],
    tip: "แตะที่หน้าจอวิดีโอ 1 ครั้งเพื่อเรียกแถบควบคุมหรือปุ่มย้อนกลับ 10 วินาทีได้ตลอดเวลา",
  },
  {
    id: "management-and-rbac",
    title: "5. การจัดการหลักสูตรและสิทธิ์ผู้ใช้งาน (Manager / Admin)",
    subtitle: "สำหรับผู้จัดการเรียนและผู้ดูแลระบบ",
    icon: <ShieldCheck size={18} />,
    steps: [
      {
        title: "ขั้นตอนที่ 1: เข้าสู่เมนูจัดการระบบ",
        description:
          "คลิกเมนู 'จัดการระบบ' บนแถบด้านซ้าย เพื่อเปิดแดชบอร์ดบริหารหลักสูตรและรายชื่อผู้เข้าอบรม",
      },
      {
        title: "ขั้นตอนที่ 2: สร้างหลักสูตรและอัปโหลดวิดีโอ",
        description:
          "ผู้จัดการ (Manager) และแอดมิน สามารถสร้างคอร์สใหม่ อัปโหลดคลิปวิดีโอ MP4/WebM และตั้งคำถามแบบทดสอบท้ายบทเรียน",
      },
      {
        title: "ขั้นตอนที่ 3: บริหารบริษัทและกำหนดสิทธิ์ (เฉพาะ Admin)",
        description:
          "ผู้ดูแลระบบ (Admin) สามารถเพิ่มบริษัทใหม่ในเมนู 'จัดการบริษัท' กำหนดบทบาทผู้ใช้ และซิงค์บัญชีจาก Microsoft 365",
      },
      {
        title: "ขั้นตอนที่ 4: ส่งออกรายงานผลการเรียน (CSV)",
        description:
          "กดปุ่มส่งออกรายงานเพื่อดาวน์โหลดไฟล์ CSV สรุปความก้าวหน้าและจำนวนคอร์สที่ผ่านของพนักงานทั้งหมด",
      },
    ],
    tip: "ตรวจสอบขั้นตอนแยกตามบทบาทอย่างละเอียดได้ที่เมนู '3. ขั้นตอนตามสิทธิ์ (Role Flow)'",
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
        className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-100 flex flex-col max-h-[85vh] overflow-hidden animate-in zoom-in-95 duration-150"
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
                คลิกที่หัวข้อเพื่อกางอ่านขั้นตอนการใช้งานทีละสเตป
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
                  className="w-full flex items-center justify-between gap-3 p-3.5 text-left cursor-pointer"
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
                    {/* Vertical Stepper (วงกลมตัวเลข 1, 2, 3, 4 + ลูกศรชี้ลง) */}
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
                              <div className="w-8 h-8 rounded-full bg-emerald-700 flex items-center justify-center text-white font-bold text-sm shadow-sm ring-4 ring-emerald-50">
                                {index + 1}
                              </div>

                              {!isLast && (
                                <div className="flex flex-col items-center my-1 text-emerald-400">
                                  <div className="w-0.5 h-3 bg-emerald-200 rounded-full" />
                                  <ArrowDown size={15} className="-mt-1 stroke-[2.5]" />
                                </div>
                              )}
                            </div>

                            {/* ฝั่งขวา: หัวข้อและคำอธิบายขั้นตอน */}
                            <div
                              className={`flex-1 min-w-0 pt-0.5 ${
                                !isLast ? "pb-4" : "pb-1"
                              }`}
                            >
                              <h5 className="font-bold text-gray-900 text-sm sm:text-base m-0 leading-snug">
                                {step.title}
                              </h5>
                              <p className="text-xs sm:text-sm text-gray-600 leading-relaxed mt-0.5 mb-0">
                                {step.description}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* กล่องเคล็ดลับด้านล่าง (Tip Box) พร้อมไอคอนหลอดไฟสีเขียว */}
                    <div className="mt-3 p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center gap-2.5 text-xs sm:text-sm text-emerald-900">
                      <Lightbulb
                        size={18}
                        className="text-emerald-600 shrink-0"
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
