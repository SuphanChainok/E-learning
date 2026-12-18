"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  AlertTriangle,
  ArrowRight,
  LogOut,
  Loader2,
} from "lucide-react";

export interface CompanyDeletedScreenProps {
  deletedCompany?: string;
  hasOtherCompanies?: boolean;
  availableCompaniesCount?: number;
  onAfterClear?: () => void;
}

const STORAGE_KEYS_TO_CLEAR = [
  "aag_active_company",
  "aag_company_course_counts_v1",
];

function clearDeletedCompanyClientStorage() {
  if (typeof window === "undefined") return;
  try {
    for (const key of STORAGE_KEYS_TO_CLEAR) {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    }
    const rawUser = window.localStorage.getItem("aag_auth_user");
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      if (parsed && typeof parsed === "object") {
        delete parsed.company;
        delete parsed.companyId;
        window.localStorage.setItem("aag_auth_user", JSON.stringify(parsed));
      }
    }
    document.documentElement.removeAttribute("data-company");
  } catch {
    // ignore storage errors
  }
}

export default function CompanyDeletedScreen({
  deletedCompany,
  hasOtherCompanies = true,
  availableCompaniesCount = 1,
  onAfterClear,
}: CompanyDeletedScreenProps) {
  const router = useRouter();
  const [navigating, setNavigating] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // เคลียร์ค่าบริษัทเก่าออกจาก LocalStorage และ Session Cookie ทันทีเมื่อหน้านี้แสดงผล
  useEffect(() => {
    clearDeletedCompanyClientStorage();
    fetch("/api/user/select-company", {
      method: "DELETE",
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((res) => res.json().catch(() => null))
      .then((data) => {
        if (data?.token && typeof window !== "undefined") {
          try {
            window.localStorage.setItem("aag_auth_token", data.token);
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  const canSelectNewCompany = hasOtherCompanies || availableCompaniesCount > 0;

  async function handleSelectNewCompany() {
    if (navigating || loggingOut) return;
    setNavigating(true);
    clearDeletedCompanyClientStorage();
    try {
      await fetch("/api/user/select-company", {
        method: "DELETE",
        credentials: "same-origin",
        cache: "no-store",
      });
    } catch {
      // ignore network error
    }
    onAfterClear?.();
    router.replace("/onboarding/select-company");
  }

  async function handleLogout() {
    if (loggingOut || navigating) return;
    setLoggingOut(true);
    clearDeletedCompanyClientStorage();
    try {
      window.localStorage.removeItem("aag_auth_token");
      window.localStorage.removeItem("aag_auth_user");
    } catch {}
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } catch {
      // ignore
    }
    window.location.replace("/");
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/30 to-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-lg w-full rounded-2xl bg-white shadow-xl shadow-slate-200/70 border border-slate-100 overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-rose-500 to-amber-500" />

        <div className="p-6 sm:p-8 text-center space-y-5">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200/80 flex items-center justify-center relative">
            <Building2 size={30} className="text-rose-600" />
            <span className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-sm ring-2 ring-white">
              <AlertTriangle size={13} />
            </span>
          </div>

          <div className="space-y-2">
            {deletedCompany && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-700 ring-1 ring-rose-200 text-xs font-bold tracking-wider uppercase">
                {deletedCompany}
              </span>
            )}
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight leading-snug">
              ไม่พบพื้นที่การเรียนรู้นี้ — บริษัทนี้ถูกลบออกจากระบบแล้ว
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
              {canSelectNewCompany
                ? "ข้อมูลและหลักสูตรของบริษัทนี้ถูกนำออกจากระบบโดยผู้ดูแลระบบแล้ว กรุณาเลือกบริษัทประจำสังกัดใหม่เพื่อเข้าใช้งานต่อ"
                : "บัญชีของคุณไม่มีบริษัทอื่นที่สามารถเข้าใช้งานได้ในขณะนี้ กรุณาออกจากระบบหรือติดต่อผู้ดูแลระบบ"}
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            {canSelectNewCompany && (
              <button
                type="button"
                onClick={handleSelectNewCompany}
                disabled={navigating || loggingOut}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-semibold text-sm shadow-md shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-60"
              >
                {navigating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>กำลังไปหน้าเลือกบริษัท...</span>
                  </>
                ) : (
                  <>
                    <span>เลือกบริษัทใหม่</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut || navigating}
              className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-semibold text-sm transition-all cursor-pointer disabled:opacity-60 ${
                canSelectNewCompany
                  ? "bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200"
                  : "bg-rose-600 hover:bg-rose-700 text-white shadow-md"
              }`}
            >
              {loggingOut ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>กำลังออกจากระบบ...</span>
                </>
              ) : (
                <>
                  <LogOut size={16} />
                  <span>ออกจากระบบ</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
