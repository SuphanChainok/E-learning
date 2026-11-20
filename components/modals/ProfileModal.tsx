"use client";

import { useState, useEffect, type FormEvent } from "react";
import {
  User as UserIcon,
  Building2,
  ShieldCheck,
  Lock,
  Loader2,
  KeyRound,
  X,
  Shield,
  Check,
  Save,
  AlertCircle,
} from "lucide-react";
import { type PublicUser, type View, getRoleLabel } from "../../lib/types";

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

function getAuthHeaders(): Record<string, string> {
  const token =
    typeof window !== "undefined"
      ? window.localStorage.getItem("aag_auth_token") || ""
      : "";
  return {
    "Content-Type": "application/json",
    "bypass-tunnel-reminder": "true",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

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
  const [profileMsg, setProfileMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // State สำหรับฟอร์มเปลี่ยนรหัสผ่าน
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passBusy, setPassBusy] = useState(false);
  const [passMsg, setPassMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Sync user name
  useEffect(() => {
    setName(user.name || "");
  }, [user.name]);

  // Handle ESC key & lock body scroll while open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const companyLabel = user.company || user.companyId || "";
  const avatarInitials = user.name
    ? user.name.trim().slice(0, 2).toUpperCase()
    : "AG";

  // บันทึกแก้ไขชื่อ-นามสกุล (คง Logic เดิมทั้งหมด)
  async function handleUpdateProfile(e: FormEvent) {
    e.preventDefault();
    setProfileBusy(true);
    setProfileMsg(null);

    try {
      const res = await fetch("/api/users/profile", {
        method: "PUT",
        credentials: "same-origin",
        headers: getAuthHeaders(),
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "อัปเดตข้อมูลไม่สำเร็จ");

      setProfileMsg({
        type: "success",
        text: "บันทึกข้อมูลส่วนตัวเรียบร้อยแล้ว",
      });
      setUser({ ...user, name });
    } catch (err: unknown) {
      setProfileMsg({
        type: "error",
        text:
          err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการบันทึก",
      });
    } finally {
      setProfileBusy(false);
    }
  }

  // บันทึกเปลี่ยนรหัสผ่าน (คง Logic เดิมทั้งหมด)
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
      setPassMsg({
        type: "error",
        text: "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร",
      });
      setPassBusy(false);
      return;
    }

    try {
      const res = await fetch("/api/users/change-password", {
        method: "POST",
        credentials: "same-origin",
        headers: getAuthHeaders(),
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
        text:
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดในการเปลี่ยนรหัสผ่าน",
      });
    } finally {
      setPassBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/45 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-bento-title"
    >
      {/* 1. กรอบ Modal หลัก (Soft Canvas Container) */}
      <div
        className="w-full max-w-lg bg-[#F4F6F8] rounded-3xl shadow-2xl border border-white/60 p-4 sm:p-5 space-y-3.5 relative my-auto max-h-[92vh] overflow-y-auto animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Top Bar */}
        <div className="flex items-center justify-between px-1">
          <h2
            id="profile-bento-title"
            className="text-sm font-bold text-slate-700 m-0"
          >
            โปรไฟล์และบัญชีผู้ใช้
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-8 h-8 rounded-full bg-white text-slate-400 hover:text-slate-700 shadow-xs border border-slate-200/60 ring-1 ring-inset ring-slate-200/60 flex items-center justify-center transition-all cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* ================================================================
            2. Bento Card ใบที่ 1: บัตรพนักงานดิจิทัล (Digital Corporate ID Card)
           ================================================================ */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 p-5 text-white shadow-md">
          {/* แสงฟุ้งตกแต่งมุมขวาบน */}
          <div
            aria-hidden="true"
            className="absolute -right-8 -top-8 w-32 h-32 rounded-full bg-emerald-400/20 blur-2xl pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute -left-6 -bottom-10 w-28 h-28 rounded-full bg-teal-300/10 blur-2xl pointer-events-none"
          />

          <div className="relative z-10 flex items-center justify-between gap-4">
            {/* ฝั่งซ้าย: Avatar กระจกฝ้า + ชื่อ + อีเมล */}
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 text-white text-xl font-bold flex items-center justify-center shrink-0 select-none">
                {avatarInitials}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className="text-lg font-bold tracking-tight truncate m-0 leading-snug"
                  title={user.name}
                >
                  {user.name}
                </p>
                <p
                  className="text-xs text-emerald-100/80 truncate mt-0.5 m-0"
                  title={user.email}
                >
                  {user.email}
                </p>
              </div>
            </div>

            {/* ฝั่งขวา: ป้ายบริษัทและสิทธิ์แบบ Glass Pill เรียงแนวตั้งชิดขวา */}
            <div className="flex flex-col items-end gap-1.5 shrink-0">
              {companyLabel && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 backdrop-blur-md border border-white/20 text-[11px] font-semibold text-white whitespace-nowrap">
                  <Building2 size={11} className="text-emerald-200 shrink-0" />
                  <span>{companyLabel}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 backdrop-blur-md border border-white/20 text-[11px] font-semibold text-white whitespace-nowrap">
                <ShieldCheck size={11} className="text-emerald-200 shrink-0" />
                <span>{getRoleLabel(user.role)}</span>
              </span>
            </div>
          </div>
        </div>

        {/* ================================================================
            3. Bento Card ใบที่ 2: การ์ดฟอร์มตั้งค่า (Floating White Form Card)
           ================================================================ */}
        <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-4">
          {/* แท็บสลับเมนูแบบ Floating Pill */}
          <div
            role="tablist"
            aria-label="เมนูตั้งค่าบัญชี"
            className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "edit"}
              onClick={() => setActiveTab("edit")}
              className={
                activeTab === "edit"
                  ? "bg-emerald-700 text-white shadow-xs rounded-lg py-2 px-3 text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  : "text-slate-600 hover:text-slate-900 rounded-lg py-2 px-3 text-xs sm:text-sm font-medium transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              }
            >
              <UserIcon size={15} className="shrink-0" />
              <span>แก้ไขข้อมูลส่วนตัว</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "password"}
              onClick={() => setActiveTab("password")}
              className={
                activeTab === "password"
                  ? "bg-emerald-700 text-white shadow-xs rounded-lg py-2 px-3 text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  : "text-slate-600 hover:text-slate-900 rounded-lg py-2 px-3 text-xs sm:text-sm font-medium transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              }
            >
              <KeyRound size={15} className="shrink-0" />
              <span>เปลี่ยนรหัสผ่าน</span>
            </button>
          </div>

          {/* ฟอร์มตามแท็บที่เลือก */}
          {activeTab === "edit" ? (
            <form
              onSubmit={handleUpdateProfile}
              className="space-y-3.5 animate-in fade-in duration-150"
            >
              {profileMsg && (
                <div
                  role="status"
                  className={`p-3 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 ${
                    profileMsg.type === "success"
                      ? "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200/80"
                      : "bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200/80"
                  }`}
                >
                  {profileMsg.type === "success" ? (
                    <Check size={15} className="text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle size={15} className="text-rose-600 shrink-0" />
                  )}
                  <span>{profileMsg.text}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="bento-fullname-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ชื่อ - นามสกุล
                </label>
                <input
                  id="bento-fullname-input"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="กรอกชื่อ-นามสกุลของคุณ"
                  className="w-full px-3.5 py-2.5 bg-slate-50/70 hover:bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 outline-none transition-all"
                />
                <span className="text-[11px] text-slate-400 mt-1.5 block">
                  ชื่อนี้จะใช้แสดงผลในระบบและพิมพ์บนใบประกาศนียบัตร
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="bento-email-input"
                    className="block text-xs font-semibold text-slate-700 m-0"
                  >
                    อีเมลองค์กร
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
                    <Lock size={10} className="shrink-0" />
                    <span>ล็อกตามระบบ</span>
                  </span>
                </div>
                <div className="relative">
                  <input
                    id="bento-email-input"
                    type="email"
                    disabled
                    value={user.email}
                    className="w-full pl-3.5 pr-10 py-2.5 bg-slate-100/80 border border-slate-200/80 rounded-xl text-sm text-slate-500 cursor-not-allowed outline-none"
                  />
                  <Lock
                    size={14}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    aria-hidden="true"
                  />
                </div>
              </div>

              {/* ปุ่ม Action ด้านล่างอยู่ภายในการ์ดนี้เลย */}
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={profileBusy}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 shadow-sm active:scale-[0.98] transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {profileBusy ? (
                    <>
                      <Loader2 className="animate-spin" size={15} />
                      <span>กำลังบันทึก...</span>
                    </>
                  ) : (
                    <>
                      <Save size={15} />
                      <span>บันทึกการเปลี่ยนแปลง</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={handleChangePassword}
              className="space-y-3.5 animate-in fade-in duration-150"
            >
              {passMsg && (
                <div
                  role="status"
                  className={`p-3 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 ${
                    passMsg.type === "success"
                      ? "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200/80"
                      : "bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200/80"
                  }`}
                >
                  {passMsg.type === "success" ? (
                    <Check size={15} className="text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle size={15} className="text-rose-600 shrink-0" />
                  )}
                  <span>{passMsg.text}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="bento-current-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  รหัสผ่านปัจจุบัน
                </label>
                <input
                  id="bento-current-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่านปัจจุบันของคุณ"
                  className="w-full px-3.5 py-2.5 bg-slate-50/70 hover:bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 outline-none transition-all"
                />
              </div>

              <div>
                <label
                  htmlFor="bento-new-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  รหัสผ่านใหม่
                </label>
                <input
                  id="bento-new-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="กำหนดรหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)"
                  className="w-full px-3.5 py-2.5 bg-slate-50/70 hover:bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 outline-none transition-all"
                />
              </div>

              <div>
                <label
                  htmlFor="bento-confirm-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ยืนยันรหัสผ่านใหม่อีกครั้ง
                </label>
                <input
                  id="bento-confirm-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่านใหม่อีกครั้งเพื่อยืนยัน"
                  className="w-full px-3.5 py-2.5 bg-slate-50/70 hover:bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 outline-none transition-all"
                />
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center gap-2 text-xs text-slate-500">
                <Shield size={14} className="text-emerald-700 shrink-0" />
                <span>
                  รหัสผ่านใหม่ควรผสมตัวอักษรและตัวเลขเพื่อความปลอดภัยสูงสุด
                </span>
              </div>

              {/* ปุ่ม Action ด้านล่างอยู่ภายในการ์ดนี้เลย */}
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={passBusy}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 shadow-sm active:scale-[0.98] transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {passBusy ? (
                    <>
                      <Loader2 className="animate-spin" size={15} />
                      <span>กำลังเปลี่ยนรหัสผ่าน...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound size={15} />
                      <span>เปลี่ยนรหัสผ่าน</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
