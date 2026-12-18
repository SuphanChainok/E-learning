"use client";

import { useState, useEffect, useRef, type FormEvent, type ChangeEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Building2,
  Plus,
  Search,
  Users,
  BookOpen,
  Edit2,
  Trash2,
  Calendar,
  Sparkles,
  Image as ImageIcon,
  Upload,
  ArrowLeft,
  Loader2,
  X,
  AlertTriangle,
  CheckCircle2,
  PenTool,
} from "lucide-react";
import { isAdminRole, type PublicUser } from "../../../lib/types.ts";
import { hasPermission } from "../../../lib/permissions";
import AccessDeniedState from "../../../components/common/AccessDeniedState";

export interface CompanyRow {
  id: string;
  name: string;
  shortName?: string;
  badge?: string;
  desc?: string;
  logo?: string;
  logoUrl?: string;
  banner?: string;
  bannerUrl?: string;
  themeColor?: "emerald" | "amber" | "teal" | "blue" | "purple";
  certificateSignatoryName?: string;
  certificateSignatoryTitle?: string;
  certificateSignatureUrl?: string;
  usersCount?: number;
  coursesCount?: number;
  createdAt?: string;
}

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

const THEME_MAP: Record<string, { label: string; bg: string; text: string; dot: string }> = {
  emerald: { label: "เขียว (Emerald)", bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-600" },
  amber: { label: "ส้ม/ทอง (Amber)", bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-600" },
  teal: { label: "เขียวอมฟ้า (Teal)", bg: "bg-teal-50", text: "text-teal-700", dot: "bg-teal-600" },
  blue: { label: "ฟ้า/น้ำเงิน (Blue)", bg: "bg-sky-50", text: "text-sky-700", dot: "bg-sky-600" },
  purple: { label: "ม่วง (Purple)", bg: "bg-purple-50", text: "text-purple-700", dot: "bg-purple-600" },
};

function formatDate(iso?: string) {
  if (!iso) return "ระบบตั้งต้น";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "ระบบตั้งต้น";
    return d.toLocaleDateString("th-TH", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "ระบบตั้งต้น";
  }
}

export default function AdminCompaniesPage() {
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [activeId, setActiveId] = useState("");
  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [desc, setDesc] = useState("");
  const [themeColor, setThemeColor] = useState<"emerald" | "amber" | "teal" | "blue" | "purple">("emerald");
  const [banner, setBanner] = useState("");
  const [logo, setLogo] = useState("");
  const [certificateSignatoryName, setCertificateSignatoryName] = useState("");
  const [certificateSignatoryTitle, setCertificateSignatoryTitle] = useState("");
  const [certificateSignatureUrl, setCertificateSignatureUrl] = useState("");
  const [uploadingSignature, setUploadingSignature] = useState(false);
  const [deletingSignature, setDeletingSignature] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");

  // Delete Confirm Modal
  const [deleteTarget, setDeleteTarget] = useState<CompanyRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

  const bannerFileInputRef = useRef<HTMLInputElement>(null);
  const logoFileInputRef = useRef<HTMLInputElement>(null);
  const signatureFileInputRef = useRef<HTMLInputElement>(null);

  // โหลดข้อมูลบริษัทและเช็คสิทธิ์ Admin
  const loadData = async () => {
    try {
      setLoading(true);
      const [compRes, authRes] = await Promise.all([
        fetch("/api/companies"),
        fetch("/api/auth/session"),
      ]);

      const compData = await compRes.json();
      if (compData.ok && Array.isArray(compData.companies)) {
        setCompanies(compData.companies);
      }

      const authData = await authRes.json();
      setCurrentUser(authData.user || null);
      if (
        authData.user &&
        (isAdminRole(authData.user.role) ||
          hasPermission(authData.user, "manage_companies"))
      ) {
        setIsAdmin(true);
      } else {
        setIsAdmin(false);
      }
      setAuthChecked(true);
    } catch (e) {
      console.error("Failed to load companies:", e);
      setAuthChecked(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // เปิด Modal สำหรับเพิ่มบริษัทใหม่
  const handleOpenCreate = () => {
    setModalMode("create");
    setActiveId("");
    setName("");
    setShortName("");
    setDesc("");
    setThemeColor("emerald");
    setBanner("");
    setLogo("");
    setCertificateSignatoryName("");
    setCertificateSignatoryTitle("");
    setCertificateSignatureUrl("");
    setModalError("");
    setIsModalOpen(true);
  };

  // เปิด Modal สำหรับแก้ไขบริษัท
  const handleOpenEdit = (comp: CompanyRow) => {
    setModalMode("edit");
    setActiveId(comp.id);
    setName(comp.name);
    setShortName(comp.shortName || comp.name);
    setDesc(comp.desc || "");
    setThemeColor(comp.themeColor || "emerald");
    setBanner(comp.banner || comp.bannerUrl || "");
    setLogo(comp.logo || comp.logoUrl || "");
    setCertificateSignatoryName(comp.certificateSignatoryName || "");
    setCertificateSignatoryTitle(comp.certificateSignatoryTitle || "");
    setCertificateSignatureUrl(comp.certificateSignatureUrl || "");
    setModalError("");
    setIsModalOpen(true);
  };

  // จัดการอัปโหลดไฟล์ภาพแบนเนอร์
  const handleBannerFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setModalError("กรุณาเลือกไฟล์รูปภาพที่ถูกต้อง");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setModalError("ขนาดไฟล์แบนเนอร์ต้องไม่เกิน 5 MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setBanner(reader.result);
        setModalError("");
      }
    };
    reader.readAsDataURL(file);
  };

  // จัดการอัปโหลดไฟล์โลโก้
  const handleLogoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setModalError("กรุณาเลือกไฟล์รูปภาพที่ถูกต้อง");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setModalError("ขนาดไฟล์โลโก้ต้องไม่เกิน 3 MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogo(reader.result);
        setModalError("");
      }
    };
    reader.readAsDataURL(file);
  };

  // อัปโหลดรูปลายเซ็นผู้รับรองเริ่มต้นของบริษัท
  const handleSignatureFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(png|jpg|jpeg|webp)$/i.test(file.name)) {
      setModalError("รองรับเฉพาะไฟล์รูปภาพ .png, .jpg, .jpeg และ .webp เท่านั้น");
      e.target.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setModalError("ขนาดไฟล์รูปลายเซ็นต้องไม่เกิน 2MB");
      e.target.value = "";
      return;
    }

    setUploadingSignature(true);
    setModalError("");
    try {
      const formData = new FormData();
      formData.append("signature", file);
      if (certificateSignatureUrl) {
        formData.append("previousUrl", certificateSignatureUrl);
      }
      const res = await fetch("/api/uploads/signature", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.url) {
        throw new Error(data.error || "อัปโหลดรูปลายเซ็นไม่สำเร็จ");
      }
      setCertificateSignatureUrl(String(data.url));
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : "อัปโหลดรูปลายเซ็นไม่สำเร็จ",
      );
    } finally {
      setUploadingSignature(false);
      e.target.value = "";
    }
  };

  const handleRemoveCompanySignature = async () => {
    if (!certificateSignatureUrl || deletingSignature) return;
    setDeletingSignature(true);
    try {
      if (certificateSignatureUrl.startsWith("/api/signatures/")) {
        await fetch("/api/uploads/signature", {
          method: "DELETE",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: certificateSignatureUrl }),
        }).catch(() => {});
      }
      setCertificateSignatureUrl("");
      if (signatureFileInputRef.current) {
        signatureFileInputRef.current.value = "";
      }
    } finally {
      setDeletingSignature(false);
    }
  };

  // บันทึกการสร้างหรือแก้ไขบริษัท
  const handleSaveCompany = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setModalError("");

    try {
      const url = "/api/companies";
      const method = modalMode === "create" ? "POST" : "PUT";
      const body = {
        id: activeId.trim().toUpperCase(),
        name: name.trim(),
        shortName: shortName.trim() || name.trim(),
        desc: desc.trim(),
        themeColor,
        banner,
        logo,
        certificateSignatoryName: certificateSignatoryName.trim(),
        certificateSignatoryTitle: certificateSignatoryTitle.trim(),
        certificateSignatureUrl: certificateSignatureUrl.trim(),
      };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "บันทึกข้อมูลไม่สำเร็จ");

      setIsModalOpen(false);
      setStatusMsg({
        type: "success",
        text: modalMode === "create" ? `สร้างบริษัท "${body.name}" สำเร็จ` : `อัปเดตข้อมูลบริษัท "${body.name}" เรียบร้อยแล้ว`,
      });
      loadData();
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการบันทึก");
    } finally {
      setSaving(false);
    }
  };

  // ลบบริษัทแบบ Cascade Delete (ลบข้อมูลที่ผูกกับบริษัทและไฟล์บนเซิร์ฟเวอร์)
  const handleDeleteCompany = async () => {
    if (!deleteTarget) return;
    setDeleting(true);

    try {
      const res = await fetch(
        `/api/admin/companies/${encodeURIComponent(deleteTarget.id)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "ลบบริษัทไม่สำเร็จ");

      // หากบริษัทที่ลบตรงกับบริษัทที่ค้างอยู่ใน LocalStorage ให้ล้างออกทันที
      try {
        const storedActive = (
          window.localStorage.getItem("aag_active_company") || ""
        )
          .trim()
          .toUpperCase();
        if (storedActive === deleteTarget.id.trim().toUpperCase()) {
          window.localStorage.removeItem("aag_active_company");
        }
      } catch {}

      const summary = data.summary as
        | {
            deletedCoursesCount?: number;
            updatedUsersCount?: number;
            deletedFilesCount?: number;
          }
        | undefined;
      const details: string[] = [];
      if (summary?.deletedCoursesCount) {
        details.push(`ลบคอร์ส ${summary.deletedCoursesCount} รายการ`);
      }
      if (summary?.deletedFilesCount) {
        details.push(`ลบไฟล์สื่อ ${summary.deletedFilesCount} ไฟล์`);
      }
      if (summary?.updatedUsersCount) {
        details.push(`อัปเดตผู้ใช้ ${summary.updatedUsersCount} บัญชี`);
      }

      setDeleteTarget(null);
      setStatusMsg({
        type: "success",
        text:
          details.length > 0
            ? `ลบบริษัท "${deleteTarget.name}" สำเร็จ (${details.join(" · ")})`
            : `ลบบริษัท "${deleteTarget.name}" สำเร็จ`,
      });
      loadData();
    } catch (err: unknown) {
      setStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "ไม่สามารถลบบริษัทได้",
      });
    } finally {
      setDeleting(false);
    }
  };

  // ฟิลเตอร์ตารางตามคำค้นหา
  const filteredCompanies = companies.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.id.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      (c.shortName && c.shortName.toLowerCase().includes(q)) ||
      (c.desc && c.desc.toLowerCase().includes(q))
    );
  });

  const canAccessCompanies = Boolean(
    currentUser && hasPermission(currentUser, "manage_companies"),
  );

  if (authChecked && !canAccessCompanies) {
    return (
      <div className="min-h-screen bg-slate-50 p-4 sm:p-8 flex items-center justify-center">
        <AccessDeniedState featureName="จัดการบริษัท" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header Breadcrumbs & Actions */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-1">
              <Link href="/" className="hover:text-emerald-800 transition flex items-center gap-1">
                <ArrowLeft size={13} /> หน้าแรก
              </Link>
              <span>/</span>
              <span>จัดการระบบ</span>
              <span>/</span>
              <span className="text-emerald-800 font-bold">จัดการบริษัท (Multi-Tenant)</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
              <Building2 className="text-emerald-800" size={28} />
              <span>การจัดการบริษัทและสังกัด</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              จัดการรายชื่อบริษัท โทนสี อัตราส่วนพนักงาน และคอร์สเรียนแยกตามสังกัด Multi-Tenant
            </p>
          </div>

          {/* ปุ่มเพิ่มบริษัทใหม่ (สีเขียวเด่นชัด Enterprise) */}
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs sm:text-sm font-bold rounded-xl shadow-md transition-all active:scale-[0.98] cursor-pointer shrink-0"
          >
            <Plus size={16} />
            <span>เพิ่มบริษัทใหม่ (Add Company)</span>
          </button>
        </div>

        {/* Status Toast */}
        {statusMsg && (
          <div
            className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between transition-all ${
              statusMsg.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {statusMsg.type === "success" ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
              <span>{statusMsg.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusMsg(null)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Toolbar: Search Bar & Info */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="ค้นหารหัส หรือชื่อบริษัท..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none transition"
            />
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 w-full sm:w-auto justify-end">
            <span>แสดงทั้งหมด</span>
            <span className="font-bold text-slate-800 bg-slate-100 px-2.5 py-0.5 rounded-full">
              {filteredCompanies.length} บริษัท
            </span>
          </div>
        </div>

        {/* Data Table View */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold uppercase text-[11px] tracking-wider">
                  <th className="py-3.5 px-4 w-28">รหัสบริษัท</th>
                  <th className="py-3.5 px-4 min-w-[220px]">ชื่อบริษัทและสังกัด</th>
                  <th className="py-3.5 px-4 w-32">โทนสีหลัก</th>
                  <th className="py-3.5 px-4 w-32 text-center">จำนวนพนักงาน</th>
                  <th className="py-3.5 px-4 w-32 text-center">จำนวนคอร์ส</th>
                  <th className="py-3.5 px-4 w-36">วันที่สร้าง</th>
                  <th className="py-3.5 px-4 w-28 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      <div className="inline-flex items-center gap-2">
                        <Loader2 className="animate-spin text-emerald-700" size={18} />
                        <span>กำลังโหลดข้อมูลบริษัท...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredCompanies.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      ไม่พบข้อมูลบริษัทที่ตรงกับคำค้นหา
                    </td>
                  </tr>
                ) : (
                  filteredCompanies.map((comp) => {
                    const theme = THEME_MAP[comp.themeColor || "emerald"] || THEME_MAP.emerald;
                    const isSystemBuiltin = ["AGE", "ABM", "AAG+"].includes(comp.id);
                    const logoSrc = comp.logo || comp.logoUrl || "";

                    return (
                      <tr key={comp.id} className="hover:bg-slate-50/80 transition-colors">
                        {/* รหัสบริษัท */}
                        <td className="py-3.5 px-4 font-mono font-extrabold text-slate-900">
                          <span className="inline-block px-2 py-0.5 bg-slate-100 rounded-md border border-slate-200 text-xs">
                            {comp.id}
                          </span>
                        </td>

                        {/* ชื่อบริษัท + โลโก้ */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            {logoSrc && !failedLogos[comp.id] ? (
                              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center p-1 shrink-0">
                                <img
                                  src={logoSrc}
                                  alt={comp.name}
                                  className="w-full h-full object-contain"
                                  onError={() =>
                                    setFailedLogos((prev) => ({
                                      ...prev,
                                      [comp.id]: true,
                                    }))
                                  }
                                />
                              </div>
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-sm flex items-center justify-center shrink-0">
                                {(comp.id || comp.name || "CO")
                                  .trim()
                                  .slice(0, 2)
                                  .toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">
                                {comp.name}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate max-w-sm">
                                {comp.desc || comp.shortName || "-"}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* โทนสีหลัก */}
                        <td className="py-3.5 px-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${theme.bg} ${theme.text}`}>
                            <span className={`w-2 h-2 rounded-full ${theme.dot}`} />
                            <span>{theme.label.split(" ")[0]}</span>
                          </span>
                        </td>

                        {/* จำนวนพนักงาน */}
                        <td className="py-3.5 px-4 text-center">
                          <span className="inline-flex items-center gap-1 text-slate-700 font-semibold">
                            <Users size={14} className="text-slate-400" />
                            <span>{comp.usersCount ?? 0}</span>
                          </span>
                        </td>

                        {/* จำนวนคอร์ส */}
                        <td className="py-3.5 px-4 text-center">
                          <span className="inline-flex items-center gap-1 text-slate-700 font-semibold">
                            <BookOpen size={14} className="text-slate-400" />
                            <span>{comp.coursesCount ?? 0}</span>
                          </span>
                        </td>

                        {/* วันที่สร้าง */}
                        <td className="py-3.5 px-4 text-slate-500 text-xs">
                          <div className="flex items-center gap-1">
                            <Calendar size={13} className="text-slate-400" />
                            <span>{formatDate(comp.createdAt)}</span>
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            {/* ปุ่มแก้ไข */}
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(comp)}
                              className="w-7 h-7 rounded-lg text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 flex items-center justify-center transition cursor-pointer"
                              title="แก้ไขข้อมูลบริษัท"
                            >
                              <Edit2 size={14} />
                            </button>

                            {/* ปุ่มลบ (ถ้าเป็นบริษัทเริ่มต้น ให้ disabled) */}
                            <button
                              type="button"
                              disabled={isSystemBuiltin}
                              onClick={() => setDeleteTarget(comp)}
                              className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
                                isSystemBuiltin
                                  ? "text-slate-300 cursor-not-allowed"
                                  : "text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                              }`}
                              title={isSystemBuiltin ? "บริษัทระบบหลักไม่สามารถลบได้" : "ลบบริษัท"}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ========================================================
          MODAL สร้าง / แก้ไขข้อมูลบริษัท
         ======================================================== */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-100 flex flex-col my-auto max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center flex-shrink-0">
                  <Building2 size={17} />
                </div>
                <h3 className="font-bold text-slate-900 text-base">
                  {modalMode === "create" ? "เพิ่มบริษัทใหม่ (Add Company)" : `แก้ไขบริษัท: ${activeId}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition cursor-pointer"
              >
                <X size={17} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSaveCompany} className="p-6 space-y-4 overflow-y-auto text-xs sm:text-sm">
              {modalError && (
                <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs flex items-center gap-1.5">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>{modalError}</span>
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
                    disabled={modalMode === "edit"}
                    placeholder="เช่น AEC, AGE-EV"
                    value={activeId}
                    onChange={(e) => setActiveId(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-semibold focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none uppercase disabled:opacity-60 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ชื่อเรียกสั้น (Short Name)
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น Asia Energy"
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ชื่อเต็มบริษัท (Company Full Name) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="เช่น บริษัท เอเชีย เอนเนอจี คอร์ปอเรชั่น จำกัด"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  รายละเอียดและพันธกิจบริษัท
                </label>
                <textarea
                  rows={2}
                  placeholder="ระบุคำอธิบายเกี่ยวกับธุรกิจและการให้บริการของบริษัท..."
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none resize-none"
                />
              </div>

              {/* เลือกแบนเนอร์ภาพตัวแทน */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <ImageIcon size={13} className="text-slate-400" />
                    <span>ภาพแบนเนอร์ตัวแทนบริษัท (ไม่บังคับ)</span>
                  </label>
                  {banner && (
                    <button
                      type="button"
                      onClick={() => {
                        setBanner("");
                        if (bannerFileInputRef.current) bannerFileInputRef.current.value = "";
                      }}
                      className="text-[11px] text-red-500 hover:text-red-700 font-medium cursor-pointer"
                    >
                      ลบ / ไม่ใส่ภาพ
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-2 mb-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBanner("");
                      if (bannerFileInputRef.current) bannerFileInputRef.current.value = "";
                    }}
                    className={`relative h-14 rounded-lg overflow-hidden border-2 transition flex flex-col items-center justify-center text-center p-1 cursor-pointer ${
                      !banner
                        ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/30"
                        : "border-slate-200 bg-slate-50 text-slate-400 hover:bg-slate-100"
                    }`}
                  >
                    <span className="text-[11px] font-bold">ไม่ใส่ภาพ</span>
                    <span className="text-[9px] text-slate-400">ใช้สีธีม</span>
                  </button>

                  {PRESET_BANNERS.map((b) => (
                    <button
                      key={b.url}
                      type="button"
                      onClick={() => setBanner(b.url)}
                      className={`relative h-14 rounded-lg overflow-hidden border-2 transition text-left cursor-pointer ${
                        banner === b.url
                          ? "border-emerald-600 ring-2 ring-emerald-600/30"
                          : "border-slate-200 opacity-60 hover:opacity-90"
                      }`}
                    >
                      <Image src={b.url} alt={b.label} fill className="object-cover" sizes="100px" />
                      {banner === b.url && (
                        <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-600 flex items-center justify-center text-white text-[10px] z-10">
                          ✓
                        </div>
                      )}
                    </button>
                  ))}
                </div>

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
              </div>

              {/* เลือกภาพโลโก้ */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Sparkles size={13} className="text-slate-400" />
                    <span>โลโก้บริษัท (ไม่บังคับ)</span>
                  </label>
                  {logo && (
                    <button
                      type="button"
                      onClick={() => {
                        setLogo("");
                        if (logoFileInputRef.current) logoFileInputRef.current.value = "";
                      }}
                      className="text-[11px] text-red-500 hover:text-red-700 font-medium cursor-pointer"
                    >
                      ลบ / ไม่ใส่โลโก้
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-2 mb-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLogo("");
                      if (logoFileInputRef.current) logoFileInputRef.current.value = "";
                    }}
                    className={`h-12 rounded-lg p-1 border-2 flex flex-col items-center justify-center transition cursor-pointer relative ${
                      !logo
                        ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/30"
                        : "border-slate-200 bg-slate-50 text-slate-400 hover:bg-slate-100"
                    }`}
                  >
                    <span className="text-[11px] font-bold">ไม่ใส่โลโก้</span>
                    <span className="text-[9px] text-slate-400">ใช้ตัวย่อ</span>
                  </button>

                  {PRESET_LOGOS.map((l) => (
                    <button
                      key={l.url}
                      type="button"
                      onClick={() => setLogo(l.url)}
                      className={`h-12 rounded-lg p-1 border-2 bg-slate-50 flex items-center justify-center transition cursor-pointer relative ${
                        logo === l.url
                          ? "border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-600/30"
                          : "border-slate-200 opacity-60 hover:opacity-90"
                      }`}
                    >
                      <Image src={l.url} alt={l.label} width={30} height={30} className="object-contain" />
                      {logo === l.url && (
                        <div className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full bg-emerald-600 flex items-center justify-center text-white text-[9px]">
                          ✓
                        </div>
                      )}
                    </button>
                  ))}
                </div>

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
                      onClick={() => setThemeColor(color.id as any)}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${color.class} ${
                        themeColor === color.id ? "ring-4 ring-slate-300 scale-110" : "opacity-80 hover:opacity-100"
                      }`}
                      title={color.label}
                    >
                      {themeColor === color.id && <span className="text-white text-xs font-bold">✓</span>}
                    </button>
                  ))}
                </div>
              </div>

              {/* ตั้งค่าผู้รับรองใบประกาศนียบัตรเริ่มต้นของบริษัท */}
              <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3">
                <div className="flex items-center gap-2">
                  <PenTool size={14} className="text-emerald-700 shrink-0" />
                  <div>
                    <span className="block text-xs font-bold text-slate-800">
                      ผู้รับรองใบประกาศนียบัตรเริ่มต้นของบริษัท (ไม่บังคับ)
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      ระบบจะเติมค่านี้ให้อัตโนมัติเมื่อสร้างหลักสูตรใหม่ของบริษัทนี้ (สามารถปรับแก้รายคอร์สได้)
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      ชื่อผู้รับรอง
                    </label>
                    <input
                      type="text"
                      maxLength={150}
                      value={certificateSignatoryName}
                      onChange={(e) => setCertificateSignatoryName(e.target.value)}
                      placeholder="เช่น นายสมชาย ใจดี"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      ตำแหน่งผู้รับรอง
                    </label>
                    <input
                      type="text"
                      maxLength={150}
                      value={certificateSignatoryTitle}
                      onChange={(e) => setCertificateSignatoryTitle(e.target.value)}
                      placeholder="เช่น ผู้อำนวยการฝ่ายทรัพยากรบุคคล"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold text-slate-700">
                    รูปลายเซ็นผู้รับรอง
                  </label>
                  <input
                    ref={signatureFileInputRef}
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={handleSignatureFileChange}
                  />
                  <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-xl bg-white border border-dashed border-slate-300">
                    <div className="h-14 w-36 rounded-lg bg-[#FDFBF7] border border-slate-200/80 flex items-center justify-center p-1.5 shrink-0">
                      {certificateSignatureUrl ? (
                        <img
                          src={certificateSignatureUrl}
                          alt="ตัวอย่างรูปลายเซ็น"
                          className="max-h-12 w-auto object-contain"
                        />
                      ) : (
                        <span className="text-[10px] text-slate-400">
                          ไม่มีรูปลายเซ็น
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-[160px] space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={uploadingSignature || deletingSignature}
                          onClick={() => signatureFileInputRef.current?.click()}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {uploadingSignature ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Upload size={12} />
                          )}
                          <span>
                            {certificateSignatureUrl
                              ? "เปลี่ยนรูปลายเซ็น"
                              : "อัปโหลดรูปลายเซ็น"}
                          </span>
                        </button>
                        {certificateSignatureUrl && (
                          <button
                            type="button"
                            disabled={uploadingSignature || deletingSignature}
                            onClick={() => void handleRemoveCompanySignature()}
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            {deletingSignature ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <Trash2 size={12} />
                            )}
                            <span>ลบรูปลายเซ็น</span>
                          </button>
                        )}
                      </div>
                      <p className="m-0 text-[10px] text-slate-400">
                        แนะนำไฟล์ PNG พื้นหลังโปร่งใส ขนาดไม่เกิน 2MB
                      </p>
                    </div>
                  </div>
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
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl text-xs transition shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {saving ? <Loader2 className="animate-spin" size={14} /> : "บันทึกข้อมูล"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL ยืนยันการลบบริษัท
         ======================================================== */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-100 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle size={24} />
            </div>
            <div className="text-center">
              <h3 className="font-extrabold text-slate-900 text-lg">
                ยืนยันการลบบริษัท?
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                คุณแน่ใจหรือไม่ว่าต้องการลบบริษัท <strong>{deleteTarget.name} ({deleteTarget.id})</strong>? การกระทำนี้ไม่สามารถย้อนกลับได้
              </p>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteCompany}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? <Loader2 className="animate-spin" size={14} /> : "ยืนยันการลบ"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
