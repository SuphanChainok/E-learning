"use client";

import { useState, useEffect, useRef, type FormEvent, type ChangeEvent } from "react";
import Image from "next/image";
import {
  Building2,
  CheckCircle2,
  ArrowRight,
  Loader2,
  Plus,
  X,
  Sparkles,
  ShieldAlert,
  Image as ImageIcon,
  Upload,
  LogOut,
} from "lucide-react";
import { isAdminRole, getUserPrimaryCompany } from "../../../lib/types.ts";

export interface CompanyOption {
  id: string;
  name: string;
  badge: string;
  desc: string;
  logo: string;
  banner: string;
  borderActive: string;
  bgActive: string;
  themeColor?: string;
  primaryColor?: string;
}

const DEFAULT_COMPANIES: CompanyOption[] = [
  {
    id: "AGE",
    name: "AGE Group",
    badge: "AGE",
    desc: "เอเชีย กรีน เอนเนอจี (พลังงานสะอาด โลจิสติกส์ และการบริหารท่าเรือครบวงจร)",
    logo: "/images/logos/age-logo.png",
    banner: "/images/banners/age-real-banner.jpg",
    borderActive: "border-emerald-600 ring-2 ring-emerald-600/30",
    bgActive: "bg-emerald-50/40",
  },
  {
    id: "AAG+",
    name: "AAG+ Auto Gallery",
    badge: "AAG+",
    desc: "ศูนย์บริการและโชว์รูมมาตรฐานยานยนต์ไฟฟ้า นวัตกรรม EV และบริการหลังการขายพรีเมียม",
    logo: "/images/logos/aag-logo.png",
    banner: "/images/banners/aag-real-banner.jpg",
    borderActive: "border-amber-600 ring-2 ring-amber-600/30",
    bgActive: "bg-amber-50/40",
  },
  {
    id: "ABM",
    name: "Asia Biomass (ABM)",
    badge: "ABM",
    desc: "ผู้นำด้านการจัดหาและแปรรูปเชื้อเพลิงชีวมวลยั่งยืน เพื่ออุตสาหกรรมสีเขียว",
    logo: "/images/logos/abm-logo.png",
    banner: "/images/banners/abm-real-banner.jpg",
    borderActive: "border-teal-600 ring-2 ring-teal-600/30",
    bgActive: "bg-teal-50/40",
  },
];

const PRESET_BANNERS = [
  { label: "พลังงานสะอาด & โลจิสติกส์ (AGE)", url: "/images/banners/age-real-banner.jpg" },
  { label: "โชว์รูม EV & ยานยนต์ (AAG+)", url: "/images/banners/aag-real-banner.jpg" },
  { label: "โรงงานชีวมวล & เกษตรกรรม (ABM)", url: "/images/banners/abm-real-banner.jpg" },
];

const PRESET_LOGOS = [
  { label: "AGE Group Logo", url: "/images/logos/age-logo.png" },
  { label: "AAG+ Auto Gallery Logo", url: "/images/logos/aag-logo.png" },
  { label: "Asia Biomass (ABM) Logo", url: "/images/logos/abm-logo.png" },
];

function getLogoFallbackBg(theme?: string) {
  switch (theme) {
    case "amber":
      return "bg-amber-50 text-amber-800 border-amber-200/80";
    case "teal":
      return "bg-teal-50 text-teal-800 border-teal-200/80";
    case "blue":
      return "bg-sky-50 text-sky-800 border-sky-200/80";
    case "purple":
      return "bg-purple-50 text-purple-800 border-purple-200/80";
    case "emerald":
    default:
      return "bg-emerald-50 text-emerald-800 border-emerald-200/80";
  }
}

export default function SelectCompanyPage() {
  const [companies, setCompanies] = useState<CompanyOption[]>(DEFAULT_COMPANIES);
  const [selected, setSelected] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  // Modal สร้างบริษัทใหม่
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newId, setNewId] = useState("");
  const [newName, setNewName] = useState("");
  const [newShortName, setNewShortName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newTheme, setNewTheme] = useState<"emerald" | "amber" | "teal" | "blue" | "purple">("emerald");
  const [newBanner, setNewBanner] = useState("");
  const [newLogo, setNewLogo] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState("");

  const bannerFileInputRef = useRef<HTMLInputElement>(null);
  const logoFileInputRef = useRef<HTMLInputElement>(null);

  // จัดการอัปโหลดไฟล์ภาพแบนเนอร์
  const handleBannerFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setCreateError("กรุณาเลือกไฟล์รูปภาพที่ถูกต้อง (PNG, JPG, WEBP, SVG)");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCreateError("ขนาดไฟล์ภาพแบนเนอร์ต้องไม่เกิน 5 MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setNewBanner(reader.result);
        setCreateError("");
      }
    };
    reader.readAsDataURL(file);
  };

  // จัดการอัปโหลดไฟล์โลโก้
  const handleLogoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setCreateError("กรุณาเลือกไฟล์รูปภาพที่ถูกต้อง (PNG, JPG, WEBP, SVG)");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setCreateError("ขนาดไฟล์โลโก้ต้องไม่เกิน 3 MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setNewLogo(reader.result);
        setCreateError("");
      }
    };
    reader.readAsDataURL(file);
  };

  // โหลดรายการบริษัทและตรวจสิทธิ์ผู้ใช้
  useEffect(() => {
    // 1. ดึงบริษัทจาก API
    fetch("/api/companies", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && Array.isArray(data.companies) && data.companies.length > 0) {
          setCompanies(data.companies);
        }
      })
      .catch(() => {});

    // 2. ตรวจสอบสิทธิ์ผู้ดูแลระบบ และดึงบริษัทเดิมของบัญชี (ถ้ามี)
    fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.user) {
          if (isAdminRole(data.user.role)) {
            setIsAdmin(true);
          }
          const currentCompany = getUserPrimaryCompany(data.user);
          if (currentCompany) {
            setSelected((prev) => prev || currentCompany);
          }
        }
      })
      .catch(() => {});
  }, []);

  const selectedCompany =
    companies.find(
      (c) => c.id.toUpperCase() === selected.trim().toUpperCase(),
    ) ?? null;

  // ยืนยันการเลือกบริษัท
  async function handleConfirm() {
    if (!selectedCompany || busy || loggingOut) return;
    const companyId = selectedCompany.id;
    setBusy(true);
    setError("");

    try {
      const res = await fetch("/api/user/select-company", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "bypass-tunnel-reminder": "true",
        },
        body: JSON.stringify({ company: companyId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "เกิดข้อผิดพลาดในการบันทึกข้อมูล");

      // บันทึกสำเร็จ อัปเดต Token / Company ใน LocalStorage แล้วแทนที่ History เข้าหน้าหลักทันที
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("aag_active_company", companyId);
          if (typeof data.token === "string" && data.token) {
            localStorage.setItem("aag_auth_token", data.token);
          }
          const rawStoredUser = localStorage.getItem("aag_auth_user");
          if (rawStoredUser) {
            const parsed = JSON.parse(rawStoredUser);
            if (parsed && typeof parsed === "object") {
              localStorage.setItem(
                "aag_auth_user",
                JSON.stringify({
                  ...parsed,
                  company: companyId,
                  companyId,
                  allowedCompanies: [companyId],
                }),
              );
            }
          }
        } catch {}
      }
      window.location.replace("/");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  // ออกจากระบบเพื่อสลับบัญชี
  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setError("");
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } catch {
      // ignore network error and clear local state anyway
    }
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("aag_auth_token");
        localStorage.removeItem("aag_auth_user");
        localStorage.removeItem("aag_active_company");
      } catch {}
      window.location.replace("/");
    }
  }

  // ส่งข้อมูลสร้างบริษัทใหม่
  async function handleCreateCompany(e: FormEvent) {
    e.preventDefault();
    setCreateBusy(true);
    setCreateError("");

    try {
      const res = await fetch("/api/companies", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: newId,
          name: newName,
          shortName: newShortName || newName,
          desc: newDesc,
          themeColor: newTheme,
          banner: newBanner,
          logo: newLogo,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "สร้างบริษัทไม่สำเร็จ");

      // เพิ่มบริษัทใหม่เข้า state ทันที
      const created = data.company as CompanyOption;
      setCompanies((prev) => [...prev.filter((c) => c.id !== created.id), created]);
      setSelected(created.id);
      setIsModalOpen(false);

      // รีเซ็ตฟอร์ม
      setNewId("");
      setNewName("");
      setNewShortName("");
      setNewDesc("");
      setNewBanner("");
      setNewLogo("");
      if (bannerFileInputRef.current) bannerFileInputRef.current.value = "";
      if (logoFileInputRef.current) logoFileInputRef.current.value = "";
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการสร้างบริษัท");
    } finally {
      setCreateBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/40 to-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-xl w-full rounded-2xl bg-white shadow-xl shadow-slate-200/70 border border-slate-100 overflow-hidden relative">
        {/* แถบสีตกแต่งด้านบนสุด */}
        <div className="h-1 w-full bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-600" />

        {/* ส่วนหัวแบบกระชับ */}
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 text-[10px] font-bold tracking-wider uppercase rounded-full">
                <Building2 size={12} /> ONBOARDING & COMPANY SETUP
              </span>
              {isAdmin && (
                <span className="inline-flex items-center px-2 py-0.5 bg-purple-50 text-purple-700 text-[10px] font-semibold rounded-full ring-1 ring-purple-200/80">
                  Admin
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight leading-snug">
              เลือกบริษัทประจำสังกัดของคุณ
            </h1>
            <p className="text-slate-500 text-xs sm:text-[13px] mt-1">
              เพื่อให้ระบบจัดเตรียมหลักสูตรและเนื้อหาการเรียนรู้ให้ตรงกับสายงานของคุณ
            </p>
          </div>

          {/* ปุ่มสร้างบริษัทใหม่ (สำหรับ Admin เท่านั้น) */}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold rounded-xl shadow-xs transition-all active:scale-[0.98] cursor-pointer shrink-0"
            >
              <Plus size={14} />
              <span>เพิ่มบริษัท</span>
            </button>
          )}
        </div>

        {/* รายการบริษัทแบบแถวเดี่ยวกระชับ (Compact Vertical List) */}
        <div className="px-5 sm:px-6 py-4">
          {error && (
            <div className="mb-3.5 p-3 text-xs sm:text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2">
              <ShieldAlert size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div
            role="radiogroup"
            aria-label="เลือกบริษัทประจำสังกัด"
            className="flex flex-col gap-3"
          >
            {companies.map((comp) => {
              const isChosen =
                selectedCompany !== null && selectedCompany.id === comp.id;
              return (
                <button
                  key={comp.id}
                  type="button"
                  role="radio"
                  aria-checked={isChosen}
                  onClick={() => setSelected(comp.id)}
                  className={`group w-full text-left cursor-pointer rounded-xl border-2 px-3.5 py-3 flex items-center gap-3.5 transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 ${
                    isChosen
                      ? "border-emerald-600 ring-2 ring-emerald-500/20 bg-emerald-50/40 shadow-xs"
                      : "border-slate-200/80 bg-white hover:border-emerald-300 hover:bg-slate-50/60 hover:shadow-xs"
                  }`}
                >
                  {/* ฝั่งซ้าย: โลโก้บริษัทในกรอบสี่เหลี่ยมมนขนาดพอดี */}
                  <div
                    className={`w-12 h-12 rounded-xl border p-1.5 shrink-0 flex items-center justify-center overflow-hidden shadow-2xs ${
                      comp.logo
                        ? "bg-white border-slate-200/90"
                        : getLogoFallbackBg(comp.themeColor)
                    }`}
                  >
                    {comp.logo ? (
                      comp.logo.startsWith("data:") ? (
                        <img
                          src={comp.logo}
                          alt={comp.badge || comp.id}
                          className="object-contain w-full h-full"
                        />
                      ) : (
                        <Image
                          src={comp.logo}
                          alt={comp.badge || comp.id}
                          width={36}
                          height={36}
                          className="object-contain w-full h-full"
                        />
                      )
                    ) : (
                      <span className="font-extrabold text-xs tracking-tight text-center leading-none">
                        {(comp.badge || comp.id).slice(0, 4)}
                      </span>
                    )}
                  </div>

                  {/* ตรงกลาง: รหัสบริษัท + ชื่อบริษัทตัวหนา + คำอธิบาย 1 บรรทัด */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider uppercase shrink-0 transition-colors ${
                          isChosen
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600 group-hover:bg-emerald-50 group-hover:text-emerald-700"
                        }`}
                      >
                        {comp.badge || comp.id}
                      </span>
                      <h3
                        className="font-bold text-slate-900 text-sm sm:text-[15px] leading-snug truncate"
                        title={comp.name}
                      >
                        {comp.name}
                      </h3>
                    </div>
                    <p className="line-clamp-1 text-xs text-slate-500 mt-0.5">
                      {comp.desc ||
                        "หลักสูตรและการพัฒนาบุคลากรสำหรับพนักงานในสังกัด"}
                    </p>
                  </div>

                  {/* ฝั่งขวา: วงกลม Radio / ไอคอนติ๊กถูกสีเขียว */}
                  <div className="shrink-0 pl-1">
                    {isChosen ? (
                      <CheckCircle2
                        className="text-emerald-600 transition-transform duration-150 scale-105"
                        size={22}
                      />
                    ) : (
                      <span className="block w-5 h-5 rounded-full border-2 border-slate-300 group-hover:border-emerald-400 transition-colors" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ส่วนท้าย: ลิงก์ออกจากระบบ + ปุ่มยืนยัน */}
        <div className="bg-slate-50/80 border-t border-slate-100 px-5 sm:px-6 py-4 flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut || busy}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-600 transition-colors cursor-pointer disabled:opacity-50 py-1"
          >
            {loggingOut ? (
              <Loader2 className="animate-spin" size={14} />
            ) : (
              <LogOut size={14} />
            )}
            <span>ออกจากระบบ</span>
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={!selectedCompany || busy || loggingOut}
            className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl font-semibold text-sm transition-all ${
              !selectedCompany
                ? "bg-slate-200 text-slate-400 cursor-not-allowed shadow-none"
                : "bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-md shadow-emerald-600/20 hover:shadow-emerald-600/30 active:scale-[0.99] cursor-pointer disabled:opacity-75 disabled:cursor-wait"
            }`}
          >
            {busy ? (
              <>
                <Loader2 className="animate-spin" size={16} />
                <span>กำลังบันทึก...</span>
              </>
            ) : (
              <>
                <span>ยืนยันและเข้าสู่ระบบ</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </div>
      </div>

      {/* ========================================================
          MODAL สำหรับ Admin สร้างบริษัทใหม่
         ======================================================== */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto animate-fade-in"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-100 flex flex-col my-auto max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center flex-shrink-0">
                  <Building2 size={17} />
                </div>
                <h3 className="font-bold text-slate-900 text-base">สร้างบริษัทใหม่ (Add Company)</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition"
              >
                <X size={17} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleCreateCompany} className="p-6 space-y-4 overflow-y-auto">
              {createError && (
                <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs">
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    รหัสย่อบริษัท (Company Code) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="เช่น AEC, AGE-EV"
                    value={newId}
                    onChange={(e) => setNewId(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-xs font-semibold focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ชื่อเรียกสั้น (Short Name)
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น Asia Energy"
                    value={newShortName}
                    onChange={(e) => setNewShortName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-xs focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ชื่อเต็มบริษัท (Company Name) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="เช่น บริษัท เอเชีย เอนเนอจี คอร์ปอเรชั่น จำกัด"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-xs focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  รายละเอียดและพันธกิจบริษัท
                </label>
                <textarea
                  rows={2}
                  placeholder="ระบุคำอธิบายเกี่ยวกับธุรกิจและการให้บริการของบริษัท..."
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-xs focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none resize-none"
                />
              </div>

              {/* เลือกแบนเนอร์ภาพตัวแทน */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <ImageIcon size={13} className="text-slate-400" />
                    <span>ภาพแบนเนอร์ตัวแทนบริษัท</span>
                    <span className="text-[11px] font-normal text-slate-400">(ไม่บังคับ)</span>
                  </label>
                  {newBanner && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewBanner("");
                        if (bannerFileInputRef.current) bannerFileInputRef.current.value = "";
                      }}
                      className="text-[11px] text-red-500 hover:text-red-700 font-medium cursor-pointer"
                    >
                      ลบ / ไม่ใส่ภาพ
                    </button>
                  )}
                </div>

                {/* ตัวเลือกแบนเนอร์: ไม่ใส่ภาพ + Presets */}
                <div className="grid grid-cols-4 gap-2 mb-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNewBanner("");
                      if (bannerFileInputRef.current) bannerFileInputRef.current.value = "";
                    }}
                    className={`relative h-14 rounded-lg overflow-hidden border-2 transition flex flex-col items-center justify-center text-center p-1 cursor-pointer ${
                      !newBanner
                        ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/30"
                        : "border-slate-200 bg-slate-50 text-slate-400 hover:bg-slate-100"
                    }`}
                  >
                    <span className="text-[11px] font-bold">ไม่ใส่ภาพ</span>
                    <span className="text-[9px] text-slate-400">ใช้สีธีม</span>
                    {!newBanner && (
                      <div className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full bg-emerald-600 flex items-center justify-center text-white text-[9px]">
                        ✓
                      </div>
                    )}
                  </button>

                  {PRESET_BANNERS.map((b) => (
                    <button
                      key={b.url}
                      type="button"
                      onClick={() => setNewBanner(b.url)}
                      className={`relative h-14 rounded-lg overflow-hidden border-2 transition text-left cursor-pointer ${
                        newBanner === b.url
                          ? "border-emerald-600 ring-2 ring-emerald-600/30"
                          : "border-slate-200 opacity-60 hover:opacity-90"
                      }`}
                    >
                      <Image src={b.url} alt={b.label} fill className="object-cover" sizes="100px" />
                      {newBanner === b.url && (
                        <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-600 flex items-center justify-center text-white text-[10px] z-10">
                          ✓
                        </div>
                      )}
                    </button>
                  ))}
                </div>

                {/* ปุ่มนำเข้าไฟล์ภาพจากเครื่อง */}
                <input
                  ref={bannerFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleBannerFileChange}
                />
                <button
                  type="button"
                  onClick={() => bannerFileInputRef.current?.click()}
                  className="w-full py-2 px-3 border border-dashed border-slate-300 hover:border-emerald-600 hover:bg-emerald-50/40 rounded-xl text-xs font-semibold text-slate-600 hover:text-emerald-700 flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Upload size={14} />
                  <span>นำเข้าภาพแบนเนอร์จากไฟล์เครื่อง (JPG, PNG, WEBP)</span>
                </button>

                {/* ตัวอย่างภาพที่นำเข้าจากไฟล์ */}
                {newBanner && newBanner.startsWith("data:") && (
                  <div className="mt-2 relative h-16 rounded-xl overflow-hidden border border-emerald-300">
                    <img src={newBanner} alt="Uploaded Banner" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-between px-3">
                      <span className="text-[11px] text-white font-bold drop-shadow">รูปภาพจากไฟล์ของคุณ</span>
                      <button
                        type="button"
                        onClick={() => {
                          setNewBanner("");
                          if (bannerFileInputRef.current) bannerFileInputRef.current.value = "";
                        }}
                        className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                      >
                        ยกเลิกรูปนี้
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* เลือกภาพโลโก้ */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Sparkles size={13} className="text-slate-400" />
                    <span>โลโก้บริษัท</span>
                    <span className="text-[11px] font-normal text-slate-400">(ไม่บังคับ)</span>
                  </label>
                  {newLogo && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewLogo("");
                        if (logoFileInputRef.current) logoFileInputRef.current.value = "";
                      }}
                      className="text-[11px] text-red-500 hover:text-red-700 font-medium cursor-pointer"
                    >
                      ลบ / ไม่ใส่โลโก้
                    </button>
                  )}
                </div>

                {/* ตัวเลือกโลโก้: ไม่ใส่โลโก้ + Presets */}
                <div className="grid grid-cols-4 gap-2 mb-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNewLogo("");
                      if (logoFileInputRef.current) logoFileInputRef.current.value = "";
                    }}
                    className={`h-12 rounded-lg p-1 border-2 flex flex-col items-center justify-center transition cursor-pointer relative ${
                      !newLogo
                        ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/30"
                        : "border-slate-200 bg-slate-50 text-slate-400 hover:bg-slate-100"
                    }`}
                  >
                    <span className="text-[11px] font-bold">ไม่ใส่โลโก้</span>
                    <span className="text-[9px] text-slate-400">ใช้ตัวย่อ</span>
                    {!newLogo && (
                      <div className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full bg-emerald-600 flex items-center justify-center text-white text-[9px]">
                        ✓
                      </div>
                    )}
                  </button>

                  {PRESET_LOGOS.map((l) => (
                    <button
                      key={l.url}
                      type="button"
                      onClick={() => setNewLogo(l.url)}
                      className={`h-12 rounded-lg p-1 border-2 bg-slate-50 flex items-center justify-center transition cursor-pointer relative ${
                        newLogo === l.url
                          ? "border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-600/30"
                          : "border-slate-200 opacity-60 hover:opacity-90"
                      }`}
                    >
                      <Image src={l.url} alt={l.label} width={30} height={30} className="object-contain" />
                      {newLogo === l.url && (
                        <div className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full bg-emerald-600 flex items-center justify-center text-white text-[9px]">
                          ✓
                        </div>
                      )}
                    </button>
                  ))}
                </div>

                {/* ปุ่มนำเข้าไฟล์โลโก้จากเครื่อง */}
                <input
                  ref={logoFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleLogoFileChange}
                />
                <button
                  type="button"
                  onClick={() => logoFileInputRef.current?.click()}
                  className="w-full py-2 px-3 border border-dashed border-slate-300 hover:border-emerald-600 hover:bg-emerald-50/40 rounded-xl text-xs font-semibold text-slate-600 hover:text-emerald-700 flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Upload size={14} />
                  <span>นำเข้าโลโก้จากไฟล์เครื่อง (PNG, SVG, JPG)</span>
                </button>

                {/* ตัวอย่างโลโก้ที่นำเข้าจากไฟล์ */}
                {newLogo && newLogo.startsWith("data:") && (
                  <div className="mt-2 flex items-center justify-between p-2 rounded-xl border border-emerald-300 bg-emerald-50/40">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-white rounded-lg p-1 border border-slate-200 flex items-center justify-center">
                        <img src={newLogo} alt="Uploaded Logo" className="w-full h-full object-contain" />
                      </div>
                      <span className="text-xs text-slate-700 font-semibold">ไฟล์โลโก้ของคุณ</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNewLogo("");
                        if (logoFileInputRef.current) logoFileInputRef.current.value = "";
                      }}
                      className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                    >
                      ยกเลิกรูปนี้
                    </button>
                  </div>
                )}
              </div>

              {/* โทนสีหลัก */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">โทนสีหลักของบริษัท</label>
                <div className="flex items-center gap-2">
                  {[
                    { id: "emerald", label: "เขียว", class: "bg-emerald-600" },
                    { id: "amber", label: "ส้ม/ทอง", class: "bg-amber-500" },
                    { id: "teal", label: "เขียวอมฟ้า", class: "bg-teal-600" },
                    { id: "blue", label: "ฟ้า/น้ำเงิน", class: "bg-sky-600" },
                    { id: "purple", label: "ม่วง", class: "bg-purple-600" },
                  ].map((color) => (
                    <button
                      key={color.id}
                      type="button"
                      onClick={() => setNewTheme(color.id as any)}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${color.class} ${
                        newTheme === color.id ? "ring-4 ring-slate-300 scale-110" : "opacity-80 hover:opacity-100"
                      }`}
                      title={color.label}
                    >
                      {newTheme === color.id && <span className="text-white text-xs font-bold">✓</span>}
                    </button>
                  ))}
                </div>
              </div>

              {/* ปุ่มบันทึก */}
              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-slate-500 hover:text-slate-800 text-xs font-medium cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={createBusy}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl text-xs transition shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {createBusy ? <Loader2 className="animate-spin" size={14} /> : "บันทึกและสร้างบริษัท"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
