"use client";

import Link from "next/link";
import { Lock, ArrowLeft, ShieldAlert } from "lucide-react";

export interface AccessDeniedStateProps {
  featureName?: string;
  onGoBack?: () => void;
}

export default function AccessDeniedState({
  featureName,
  onGoBack,
}: AccessDeniedStateProps) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl border border-gray-200/80 shadow-lg p-7 sm:p-8 text-center flex flex-col items-center">
        <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-600 flex items-center justify-center shadow-xs mb-4 relative">
          <Lock size={28} />
          <span className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-amber-100 border-2 border-white text-amber-700 flex items-center justify-center">
            <ShieldAlert size={12} />
          </span>
        </div>

        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200/70 text-[11px] font-bold uppercase tracking-wider mb-2">
          ACCESS RESTRICTED · ล็อกไว้
        </span>

        <h2 className="m-0 text-lg sm:text-xl font-extrabold text-gray-900 leading-snug">
          คุณยังไม่ได้รับสิทธิ์เข้าถึงฟังก์ชันนี้
        </h2>

        <p className="m-0 mt-2 text-xs sm:text-sm text-gray-500 leading-relaxed">
          {featureName
            ? `เมนู "${featureName}" ยังถูกล็อกสำหรับบัญชีของคุณ กรุณาติดต่อผู้ดูแลระบบ (Admin / Super Admin) เพื่อขออนุมัติปลดล็อกสิทธิ์`
            : "หน้านี้ยังถูกล็อกสำหรับบัญชีของคุณ กรุณาติดต่อผู้ดูแลระบบ (Admin / Super Admin) เพื่อขออนุมัติปลดล็อกสิทธิ์"}
        </p>

        <div className="w-full mt-6">
          {onGoBack ? (
            <button
              type="button"
              onClick={onGoBack}
              className="w-full py-2.5 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold shadow-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ArrowLeft size={16} />
              <span>กลับสู่หน้าหลัก</span>
            </button>
          ) : (
            <Link
              href="/"
              className="w-full py-2.5 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold shadow-sm inline-flex items-center justify-center gap-2 transition-colors text-decoration-none"
            >
              <ArrowLeft size={16} />
              <span>กลับสู่หน้าหลัก</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
