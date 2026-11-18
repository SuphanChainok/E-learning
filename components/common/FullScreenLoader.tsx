"use client";

import Image from "next/image";

export interface FullScreenLoaderProps {
  text?: string;
  subtext?: string;
  logoUrl?: string;
}

export default function FullScreenLoader({
  text = "กำลังเตรียมข้อมูลระบบ...",
  subtext = "กรุณารอสักครู่ ระบบกำลังยืนยันความปลอดภัยและเตรียมพื้นที่เรียนรู้",
  logoUrl = "/images/logos/age-logo.png",
}: FullScreenLoaderProps) {
  return (
    <div
      className="fixed inset-0 z-[9999] w-screen h-screen bg-[#F8F9FA] flex flex-col items-center justify-center p-4 select-none animate-fade-in"
      style={{ margin: 0 }}
      role="status"
      aria-label="Loading screen"
    >
      <div className="flex flex-col items-center text-center max-w-sm mx-auto">
        {/* วงแหวนหมุนรอบโลโก้ (Spinning Ring with Center Logo) */}
        <div className="relative w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center">
          {/* ขอบรางสีเทาอ่อน (Track Ring) */}
          <div className="absolute inset-0 rounded-full border-4 border-gray-200/80" />

          {/* วงแหวนสีเขียวหลักขององค์กรหมุนรอบ (Spinning Green Ring) */}
          <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-emerald-600 border-r-emerald-500 animate-spin" />

          {/* กล่องโลโก้ AGE ตรงกลาง พร้อมเอฟเฟกต์กระพริบนุ่มนวล (Pulsing Center Box) */}
          <div className="relative w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white shadow-xs border border-slate-200/90 p-2 flex items-center justify-center animate-pulse">
            <Image
              src={logoUrl || "/images/logos/age-logo.png"}
              alt="AGE Logo"
              width={34}
              height={34}
              className="w-full h-full object-contain"
              priority
            />
          </div>
        </div>

        {/* ข้อความประกอบ Loading Text */}
        <h3 className="mt-6 text-sm sm:text-base font-extrabold text-slate-800 tracking-tight animate-pulse">
          {text}
        </h3>
        {subtext && (
          <p className="mt-1 text-xs text-slate-500 animate-pulse">
            {subtext}
          </p>
        )}

        {/* แถบระบุมาตรฐานองค์กร Enterprise */}
        <div className="mt-5 inline-flex items-center gap-2 px-3 py-1 bg-white border border-slate-200 rounded-full shadow-2xs">
          <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
          <span className="text-[11px] font-semibold text-slate-600">
            AGE Group Learning Platform
          </span>
        </div>
      </div>
    </div>
  );
}
