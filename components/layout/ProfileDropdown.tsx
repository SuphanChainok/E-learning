"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useSession, signOut } from "next-auth/react";
import { User, Building2, LogOut, ChevronDown } from "lucide-react";

export default function ProfileDropdown() {
  const { data: session, status } = useSession();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // ปิดเมนูเมื่อคลิกนอกพื้นที่ (Click Outside) และเมื่อกดปุ่ม Escape
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  // 1. กำลังโหลดข้อมูลผู้ใช้ (Skeleton Loader)
  if (status === "loading") {
    return (
      <div className="flex items-center gap-2">
        <div className="w-10 h-10 rounded-full bg-slate-200 animate-pulse border border-slate-300/60" />
      </div>
    );
  }

  // 2. หากยังไม่ได้เข้าสู่ระบบ
  if (!session?.user) {
    return (
      <Link
        href="/login"
        className="px-4 py-2 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-xl transition shadow-xs"
      >
        เข้าสู่ระบบ
      </Link>
    );
  }

  const { name, email, image } = session.user;
  const initial = name ? name.trim().charAt(0).toUpperCase() : "U";

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      {/* ปุ่ม Avatar Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="true"
        title="เมนูผู้ใช้งาน"
        className="flex items-center gap-2 p-1 rounded-full hover:ring-2 hover:ring-emerald-500/30 transition focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
      >
        {image ? (
          <img
            src={image}
            alt={name || "Avatar"}
            className="w-10 h-10 rounded-full object-cover border border-slate-200 shadow-xs"
          />
        ) : (
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-700 to-teal-900 text-white font-bold text-base flex items-center justify-center shadow-xs border border-emerald-600/50">
            {initial}
          </div>
        )}
        <ChevronDown
          size={16}
          className={`text-slate-500 hidden sm:block transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* กล่อง Dropdown ลอยตัว */}
      {isOpen && (
        <div
          role="menu"
          aria-orientation="vertical"
          className="absolute right-0 mt-2 w-64 origin-top-right rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-black/5 border border-slate-100 z-50 animate-in fade-in zoom-in-95 duration-150 focus:outline-none"
        >
          {/* ส่วนหัว (Header): ข้อมูลผู้ใช้ */}
          <div className="px-3.5 py-3 bg-slate-50/80 rounded-xl mb-1 border border-slate-100">
            <p className="text-xs font-semibold text-slate-400">ลงชื่อเข้าใช้ด้วย</p>
            <p className="text-sm font-bold text-slate-900 truncate mt-0.5">{name || "ผู้ใช้งาน"}</p>
            <p className="text-xs text-slate-500 truncate mt-0.5">{email || "-"}</p>
          </div>

          <div className="my-1 border-t border-slate-100" />

          {/* รายการเมนูหลัก */}
          <div className="space-y-0.5">
            {/* เมนู 1: หน้าโปรไฟล์ส่วนตัว */}
            <Link
              href="/profile"
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm font-medium text-slate-700 hover:text-emerald-800 hover:bg-emerald-50/70 rounded-xl transition cursor-pointer"
            >
              <User size={17} className="text-slate-400 group-hover:text-emerald-700" />
              <span>หน้าโปรไฟล์ส่วนตัว (My Profile)</span>
            </Link>

            {/* เมนู 2: จัดการบริษัท */}
            <Link
              href="/onboarding/select-company"
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm font-medium text-slate-700 hover:text-emerald-800 hover:bg-emerald-50/70 rounded-xl transition cursor-pointer"
            >
              <Building2 size={17} className="text-slate-400 group-hover:text-emerald-700" />
              <span>จัดการบริษัท (Switch Company)</span>
            </Link>
          </div>

          <div className="my-1 border-t border-slate-100" />

          {/* เมนู 3: ออกจากระบบ (Log out) */}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsOpen(false);
              signOut({ callbackUrl: "/login" });
            }}
            className="flex items-center gap-2.5 w-full px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 hover:text-red-700 rounded-xl transition cursor-pointer"
          >
            <LogOut size={17} className="text-red-500" />
            <span>ออกจากระบบ (Log out)</span>
          </button>
        </div>
      )}
    </div>
  );
}
