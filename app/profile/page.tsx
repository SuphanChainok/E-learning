"use client";

import { useState, useEffect, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  User as UserIcon,
  Mail,
  Building2,
  ShieldCheck,
  Lock,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  BookOpen,
  Award,
  Clock,
  KeyRound,
  UserCheck,
} from "lucide-react";
import {
  PublicUser,
  COMPANIES_INFO,
  getRoleLabel,
  hasSelectedCompany,
} from "../../lib/types";
import CompanyDeletedScreen from "../../components/common/CompanyDeletedScreen";
import AvatarManager from "../../components/profile/AvatarManager";

export default function ProfilePage() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [companyDeleted, setCompanyDeleted] = useState<{
    deletedCompany: string;
    hasOtherCompanies: boolean;
    availableCompaniesCount: number;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<"edit" | "password">("edit");

  // State สำหรับฟอร์มแก้ไขข้อมูลส่วนตัว
  const [name, setName] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // State สำหรับฟอร์มเปลี่ยนรหัสผ่าน
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passBusy, setPassBusy] = useState(false);
  const [passMsg, setPassMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // ดึงข้อมูลเซสชันผู้ใช้ปัจจุบัน
  useEffect(() => {
    fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => ({ status: res.status, data: await res.json() }))
      .then(({ status, data }) => {
        if (status === 404 && data?.code === "COMPANY_DELETED") {
          setCompanyDeleted({
            deletedCompany: String(data.deletedCompany || ""),
            hasOtherCompanies: data.hasOtherCompanies ?? true,
            availableCompaniesCount: data.availableCompaniesCount ?? 1,
          });
          return;
        }
        if (!data.user) {
          window.location.replace("/");
          return;
        }
        if (!hasSelectedCompany(data.user)) {
          window.location.replace("/onboarding/select-company");
          return;
        }
        setUser(data.user);
        setName(data.user.name || "");
      })
      .catch(() => {
        window.location.replace("/");
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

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
      if (user) {
        setUser({ ...user, name });
      }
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

  if (companyDeleted) {
    return (
      <CompanyDeletedScreen
        deletedCompany={companyDeleted.deletedCompany}
        hasOtherCompanies={companyDeleted.hasOtherCompanies}
        availableCompaniesCount={companyDeleted.availableCompaniesCount}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="flex items-center gap-3 text-slate-500 font-medium">
          <Loader2 className="animate-spin text-emerald-700" size={24} />
          <span>กำลังโหลดข้อมูลโปรไฟล์…</span>
        </div>
      </div>
    );
  }

  if (!user) return null;

  const companyConfig = user.company ? COMPANIES_INFO[user.company] : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-8 py-3.5">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-bold text-slate-600 hover:text-emerald-800 transition"
          >
            <ArrowLeft size={18} />
            <span>กลับสู่หน้าหลัก</span>
          </Link>
          <span className="text-xs font-semibold px-3 py-1 bg-emerald-50 text-emerald-800 rounded-full border border-emerald-100">
            AAG+ LEARNING ACADEMY
          </span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 sm:p-8 space-y-8">
        {/* Header Title */}
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            โปรไฟล์และการตั้งค่าบัญชี
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            จัดการข้อมูลส่วนตัว ความปลอดภัย และดูภาพรวมการเรียนรู้ของคุณ
          </p>
        </div>

        {/* Section 1 & Learning Stats Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Card: ข้อมูลส่วนตัว (Profile Overview) */}
          <div className="lg:col-span-1 bg-white border border-slate-200/90 rounded-3xl p-6 shadow-xs flex flex-col items-center text-center">
            {/* Avatar & Photo Manager */}
            <div className="w-full mb-3">
              <AvatarManager
                user={user}
                onAvatarUpdated={(avatarUrl, avatarSource) =>
                  setUser((prev) =>
                    prev ? { ...prev, avatarUrl, avatarSource } : prev,
                  )
                }
              />
            </div>

            <h2 className="text-xl font-bold text-slate-900">{user.name}</h2>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
              <Mail size={13} className="text-slate-400" />
              {user.email}
            </p>

            {/* Role & Company Badges */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 w-full">
              <span className="inline-flex items-center gap-1 px-3 py-1 bg-slate-100 text-slate-700 text-xs font-semibold rounded-full border border-slate-200">
                <ShieldCheck size={14} className="text-emerald-700" />
                {getRoleLabel(user.role)}
              </span>
              {user.company && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-800 text-xs font-bold rounded-full border border-emerald-200/70">
                  <Building2 size={13} />
                  {user.company}
                </span>
              )}
            </div>

            {/* Company Card Info */}
            {companyConfig && (
              <div className="mt-6 w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl flex items-center gap-3 text-left">
                {companyConfig.logoPath ? (
                  <div className="w-12 h-12 bg-white rounded-xl p-1.5 border border-slate-200/80 flex items-center justify-center flex-shrink-0 shadow-xs">
                    <Image
                      src={companyConfig.logoPath}
                      alt={companyConfig.name}
                      width={36}
                      height={36}
                      unoptimized={
                        companyConfig.logoPath.startsWith("data:") ||
                        companyConfig.logoPath.startsWith("http")
                      }
                      className="object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-sm flex items-center justify-center shrink-0">
                    {(companyConfig.badge || user.company || "CO")
                      .trim()
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-bold text-slate-800 truncate">
                    {companyConfig.name}
                  </span>
                  <span className="block text-[11px] text-slate-500 truncate">
                    {companyConfig.shortDesc}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Card: ส่วนเสริม สถิติการเรียน (Learning Stats) */}
          <div className="lg:col-span-2 bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <Award size={20} className="text-amber-500" />
                  สถิติและความคืบหน้าการเรียนรู้
                </h3>
                <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
                  อัปเดตล่าสุด
                </span>
              </div>
              <p className="text-xs text-slate-500 mb-6">
                บันทึกการเรียนรู้สะสมและชั่วโมงการอบรมในหลักสูตรทั้งหมดของคุณ
              </p>

              {/* Stat Metric Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center gap-3.5">
                  <div className="w-11 h-11 bg-emerald-100/80 text-emerald-800 rounded-xl flex items-center justify-center flex-shrink-0">
                    <BookOpen size={20} />
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-400 block">
                      คอร์สที่เรียนจบ
                    </span>
                    <strong className="text-xl font-extrabold text-slate-900">
                      4 <small className="text-xs font-normal text-slate-500">คอร์ส</small>
                    </strong>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center gap-3.5">
                  <div className="w-11 h-11 bg-amber-100/80 text-amber-800 rounded-xl flex items-center justify-center flex-shrink-0">
                    <Clock size={20} />
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-400 block">
                      เวลาเรียนสะสม
                    </span>
                    <strong className="text-xl font-extrabold text-slate-900">
                      120 <small className="text-xs font-normal text-slate-500">นาที</small>
                    </strong>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center gap-3.5">
                  <div className="w-11 h-11 bg-teal-100/80 text-teal-800 rounded-xl flex items-center justify-center flex-shrink-0">
                    <Award size={20} />
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-400 block">
                      ประกาศนียบัตร
                    </span>
                    <strong className="text-xl font-extrabold text-slate-900">
                      4 <small className="text-xs font-normal text-slate-500">ใบ</small>
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <span>เป้าหมายประจำปี: สำเร็จ 100% ตามมาตรฐานองค์กร</span>
              <Link href="/" className="font-bold text-emerald-800 hover:underline">
                เข้าสู่คลังบทเรียน →
              </Link>
            </div>
          </div>
        </div>

        {/* Section 2: ฟอร์มจัดการข้อมูลส่วนตัว (Edit Profile & Change Password Tabs) */}
        <div className="bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-xs">
          {/* Tab Navigation */}
          <div className="flex items-center gap-2 border-b border-slate-100 pb-4 mb-6">
            <button
              onClick={() => setActiveTab("edit")}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition cursor-pointer ${
                activeTab === "edit"
                  ? "bg-emerald-800 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <UserCheck size={17} />
              แก้ไขข้อมูลส่วนตัว
            </button>
            <button
              onClick={() => setActiveTab("password")}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition cursor-pointer ${
                activeTab === "password"
                  ? "bg-emerald-800 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <KeyRound size={17} />
              เปลี่ยนรหัสผ่าน
            </button>
          </div>

          {/* Tab Content 1: แก้ไขข้อมูลส่วนตัว */}
          {activeTab === "edit" && (
            <form onSubmit={handleUpdateProfile} className="max-w-xl space-y-5">
              {profileMsg && (
                <div
                  className={`p-4 rounded-xl text-sm font-medium ${
                    profileMsg.type === "success"
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-red-50 text-red-800 border border-red-200"
                  }`}
                >
                  {profileMsg.text}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  ชื่อ - นามสกุล
                </label>
                <div className="relative">
                  <UserIcon className="absolute left-3.5 top-3.5 text-slate-400" size={18} />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="กรอกชื่อ-นามสกุลของคุณ"
                    className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-600 outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  อีเมลองค์กร (ไม่สามารถเปลี่ยนได้)
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3.5 text-slate-400" size={18} />
                  <input
                    type="email"
                    disabled
                    value={user.email}
                    className="w-full pl-10 pr-4 py-3 bg-slate-100 border border-slate-200 rounded-xl text-slate-500 cursor-not-allowed outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={profileBusy}
                className="inline-flex items-center justify-center gap-2 py-3 px-6 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl transition shadow-md disabled:opacity-50 cursor-pointer text-sm"
              >
                {profileBusy ? <Loader2 className="animate-spin" size={16} /> : "บันทึกข้อมูลส่วนตัว"}
              </button>
            </form>
          )}

          {/* Tab Content 2: เปลี่ยนรหัสผ่าน */}
          {activeTab === "password" && (
            <form onSubmit={handleChangePassword} className="max-w-xl space-y-5">
              {passMsg && (
                <div
                  className={`p-4 rounded-xl text-sm font-medium ${
                    passMsg.type === "success"
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-red-50 text-red-800 border border-red-200"
                  }`}
                >
                  {passMsg.text}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  รหัสผ่านปัจจุบัน
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3.5 text-slate-400" size={18} />
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="กรอกรหัสผ่านปัจจุบัน"
                    className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-600 outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3.5 text-slate-400" size={18} />
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="กำหนดรหัสผ่านใหม่"
                    className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-600 outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  ยืนยันรหัสผ่านใหม่อีกครั้ง
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3.5 text-slate-400" size={18} />
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
                    className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-600 outline-none transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={passBusy}
                className="inline-flex items-center justify-center gap-2 py-3 px-6 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl transition shadow-md disabled:opacity-50 cursor-pointer text-sm"
              >
                {passBusy ? <Loader2 className="animate-spin" size={16} /> : "เปลี่ยนรหัสผ่าน"}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
