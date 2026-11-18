"use client";

import { useState, useEffect, type FormEvent } from "react";
import Image from "next/image";
import {
  User as UserIcon,
  Mail,
  Building2,
  ShieldCheck,
  Lock,
  CheckCircle2,
  Loader2,
  KeyRound,
  UserCheck,
  X,
  Shield,
  Sparkles,
  Check,
} from "lucide-react";
import {
  type PublicUser,
  type View,
  COMPANIES_INFO,
  getRoleLabel,
  normalizeRole,
} from "../../lib/types";

export interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: PublicUser;
  setUser: (u: PublicUser) => void;
  finishedCount?: number;
  totalMinutes?: number;
  certifiedCount?: number;
  navigate?: (v: View) => void;
}

type TabType = "edit" | "password";

export default function ProfileModal({
  isOpen,
  onClose,
  user,
  setUser,
}: ProfileModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>("edit");

  // State สำหรับฟอร์มแก้ไขข้อมูลส่วนตัว
  const [name, setName] = useState(user.name || "");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // State สำหรับฟอร์มเปลี่ยนรหัสผ่าน
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passBusy, setPassBusy] = useState(false);
  const [passMsg, setPassMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Sync user name
  useEffect(() => {
    setName(user.name || "");
  }, [user.name]);

  // Handle ESC key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const roleKey = normalizeRole(user.role);
  const companyConfig = user.company ? COMPANIES_INFO[user.company] : null;

  // บันทึกแก้ไขชื่อ-นามสกุล
  async function handleUpdateProfile(e: FormEvent) {
    e.preventDefault();
    setProfileBusy(true);
    setProfileMsg(null);

    try {
      const res = await fetch("/api/users/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "อัปเดตข้อมูลไม่สำเร็จ");

      setProfileMsg({ type: "success", text: "บันทึกข้อมูลส่วนตัวเรียบร้อยแล้ว" });
      setUser({ ...user, name });
    } catch (err: unknown) {
      setProfileMsg({
        type: "error",
        text: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการบันทึก",
      });
    } finally {
      setProfileBusy(false);
    }
  }

  // บันทึกเปลี่ยนรหัสผ่าน
  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPassBusy(true);
    setPassMsg(null);

    if (newPassword !== confirmPassword) {
      setPassMsg({ type: "error", text: "รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน" });
      setPassBusy(false);
      return;
    }

    if (newPassword.length < 6) {
      setPassMsg({ type: "error", text: "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร" });
      setPassBusy(false);
      return;
    }

    try {
      const res = await fetch("/api/users/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "เปลี่ยนรหัสผ่านไม่สำเร็จ");

      setPassMsg({ type: "success", text: "เปลี่ยนรหัสผ่านสำเร็จแล้ว" });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: unknown) {
      setPassMsg({
        type: "error",
        text: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการเปลี่ยนรหัสผ่าน",
      });
    } finally {
      setPassBusy(false);
    }
  }

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-3 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div
        className="modal-box relative bg-white rounded-3xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-100 flex flex-col max-h-[90vh] my-auto animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ========================================================
            1. Hero Banner ด้านบน (Gradient & Decorative Pattern)
           ======================================================== */}
        <div className="relative h-24 sm:h-28 bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 overflow-hidden shrink-0">
          {/* Decorative Circles */}
          <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-white/5 blur-2xl" />
          <div className="absolute -bottom-10 left-10 w-32 h-32 rounded-full bg-emerald-500/10 blur-xl" />

          {/* Close Button on Banner */}
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-black/25 hover:bg-black/45 text-white/90 hover:text-white backdrop-blur-sm flex items-center justify-center transition cursor-pointer z-10"
            aria-label="ปิดหน้าต่าง"
          >
            <X size={17} />
          </button>
        </div>

        {/* ========================================================
            2. ส่วนข้อมูลผู้ใช้งาน (Avatar ซ้อนบน Banner + Profile Overview)
           ======================================================== */}
        <div className="px-5 sm:px-7 -mt-10 sm:-mt-12 shrink-0">
          <div className="flex items-end justify-between gap-3">
            {/* Avatar Circle ใหญ่คมชัด */}
            <div className="relative w-20 h-20 sm:w-22 sm:h-22 rounded-full bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-900 text-white flex items-center justify-center text-2xl sm:text-3xl font-extrabold shadow-lg border-4 border-white shrink-0">
              {user.name ? user.name.slice(0, 2).toUpperCase() : "AG"}
              <div
                className="absolute bottom-0 right-0 w-6 h-6 bg-emerald-500 border-2 border-white rounded-full flex items-center justify-center shadow-xs"
                title="บัญชีที่ผ่านการยืนยันแล้ว"
              >
                <CheckCircle2 size={13} className="text-white" />
              </div>
            </div>

            {/* กล่องสังกัดบริษัทมุมขวาบน */}
            {companyConfig && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200/80 rounded-2xl shadow-2xs mb-1">
                <div className="w-6 h-6 bg-white rounded-lg p-0.5 border border-slate-200/60 flex items-center justify-center shrink-0">
                  <Image
                    src={companyConfig.logoPath}
                    alt={companyConfig.name}
                    width={20}
                    height={20}
                    className="object-contain"
                  />
                </div>
                <span className="text-xs font-bold text-slate-800 truncate">
                  {companyConfig.name}
                </span>
              </div>
            )}
          </div>

          {/* ชื่อ, อีเมล และ ป้ายสถานะ */}
          <div className="mt-3">
            <h2 id="profile-modal-title" className="text-lg sm:text-xl font-bold text-slate-900 leading-tight">
              {user.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 truncate">
              <Mail size={13} className="text-slate-400 shrink-0" />
              <span className="truncate">{user.email}</span>
            </p>

            {/* Badges Row */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-slate-100 text-slate-700 text-[11px] font-semibold rounded-full border border-slate-200">
                <ShieldCheck size={12} className="text-emerald-700" />
                {getRoleLabel(user.role)}
              </span>
              {user.company && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-50 text-emerald-800 text-[11px] font-bold rounded-full border border-emerald-200/80">
                  <Building2 size={11} />
                  {user.company}
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-teal-50 text-teal-700 text-[10px] font-medium rounded-full border border-teal-200/60">
                <Sparkles size={10} className="text-amber-500" />
                บัญชีองค์กร
              </span>
            </div>
          </div>
        </div>

        {/* ========================================================
            3. แท็บสลับ 2 โหมด: "แก้ไขข้อมูลส่วนตัว" และ "เปลี่ยนรหัสผ่าน"
           ======================================================== */}
        <div className="px-5 sm:px-7 mt-4 shrink-0">
          <div className="bg-slate-100/80 p-1 rounded-2xl grid grid-cols-2 gap-1 border border-slate-200/50">
            <button
              type="button"
              onClick={() => setActiveTab("edit")}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
                activeTab === "edit"
                  ? "bg-white text-emerald-900 font-bold shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
              }`}
            >
              <UserCheck size={16} className={activeTab === "edit" ? "text-emerald-700" : "text-slate-400"} />
              <span>แก้ไขข้อมูลส่วนตัว</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("password")}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
                activeTab === "password"
                  ? "bg-white text-emerald-900 font-bold shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
              }`}
            >
              <KeyRound size={16} className={activeTab === "password" ? "text-emerald-700" : "text-slate-400"} />
              <span>เปลี่ยนรหัสผ่าน</span>
            </button>
          </div>
        </div>

        {/* ========================================================
            4. ส่วนฟอร์มเนื้อหา (Scrollable ภายในถ้าจอเล็ก)
           ======================================================== */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-4">
          {/* TAB 1: แก้ไขข้อมูลส่วนตัว */}
          {activeTab === "edit" && (
            <form onSubmit={handleUpdateProfile} className="space-y-3.5 animate-in fade-in duration-150">
              {profileMsg && (
                <div
                  className={`p-3 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 ${
                    profileMsg.type === "success"
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-red-50 text-red-800 border border-red-200"
                  }`}
                >
                  {profileMsg.type === "success" && <Check size={16} className="text-emerald-600 shrink-0" />}
                  <span>{profileMsg.text}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  ชื่อ - นามสกุล
                </label>
                <div className="relative">
                  <UserIcon className="absolute left-3.5 top-3 text-slate-400" size={17} />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="กรอกชื่อ-นามสกุลของคุณ"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-sm hover:border-slate-300 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none transition"
                  />
                </div>
                <span className="text-[11px] text-slate-400 block mt-1">
                  ชื่อนี้จะใช้สำหรับการแสดงผลในระบบและบนใบประกาศนียบัตร
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                  <span>อีเมลองค์กร</span>
                  <span className="text-[10px] font-normal text-slate-400">ล็อกตามระบบ</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3 text-slate-400" size={17} />
                  <input
                    type="email"
                    disabled
                    value={user.email}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-100/90 border border-slate-200/80 rounded-xl text-slate-500 text-sm cursor-not-allowed outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="py-2.5 px-4 text-slate-500 hover:text-slate-800 font-medium text-xs sm:text-sm cursor-pointer"
                >
                  ปิด
                </button>
                <button
                  type="submit"
                  disabled={profileBusy}
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-6 bg-gradient-to-r from-emerald-800 to-teal-800 hover:from-emerald-900 hover:to-teal-900 text-white font-bold rounded-xl transition shadow-md disabled:opacity-50 cursor-pointer text-xs sm:text-sm active:scale-[0.98]"
                >
                  {profileBusy ? <Loader2 className="animate-spin" size={15} /> : "บันทึกการเปลี่ยนแปลง"}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: เปลี่ยนรหัสผ่าน */}
          {activeTab === "password" && (
            <form onSubmit={handleChangePassword} className="space-y-3 animate-in fade-in duration-150">
              {passMsg && (
                <div
                  className={`p-3 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 ${
                    passMsg.type === "success"
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-red-50 text-red-800 border border-red-200"
                  }`}
                >
                  {passMsg.type === "success" && <Check size={16} className="text-emerald-600 shrink-0" />}
                  <span>{passMsg.text}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  รหัสผ่านปัจจุบัน
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-2.5 text-slate-400" size={16} />
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="กรอกรหัสผ่านปัจจุบันของคุณ"
                    className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-sm hover:border-slate-300 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  รหัสผ่านใหม่
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-2.5 text-slate-400" size={16} />
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="กำหนดรหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)"
                    className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-sm hover:border-slate-300 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ยืนยันรหัสผ่านใหม่อีกครั้ง
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-2.5 text-slate-400" size={16} />
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="กรอกรหัสผ่านใหม่อีกครั้งเพื่อยืนยัน"
                    className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-sm hover:border-slate-300 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none transition"
                  />
                </div>
              </div>

              {/* Security Hint Box */}
              <div className="p-2.5 bg-slate-50 border border-slate-200/70 rounded-xl flex items-center gap-2 text-xs text-slate-500">
                <Shield size={15} className="text-emerald-700 shrink-0" />
                <span>รหัสผ่านใหม่ควรผสมตัวอักษรและตัวเลขเพื่อความปลอดภัยสูงสุด</span>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="py-2.5 px-4 text-slate-500 hover:text-slate-800 font-medium text-xs sm:text-sm cursor-pointer"
                >
                  ปิด
                </button>
                <button
                  type="submit"
                  disabled={passBusy}
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-6 bg-gradient-to-r from-emerald-800 to-teal-800 hover:from-emerald-900 hover:to-teal-900 text-white font-bold rounded-xl transition shadow-md disabled:opacity-50 cursor-pointer text-xs sm:text-sm active:scale-[0.98]"
                >
                  {passBusy ? <Loader2 className="animate-spin" size={15} /> : "เปลี่ยนรหัสผ่าน"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
