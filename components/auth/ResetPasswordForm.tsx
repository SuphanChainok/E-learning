"use client";

import { useState, useEffect, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Lock,
  CheckCircle2,
  Loader2,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  AlertCircle,
} from "lucide-react";

export interface ResetPasswordFormProps {
  token: string;
  mode?: string | null;
}

export default function ResetPasswordForm({
  token,
  mode,
}: ResetPasswordFormProps) {
  const router = useRouter();
  const isSetupMode = (mode || "").trim().toLowerCase() === "setup";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [redirectSeconds, setRedirectSeconds] = useState(3);
  const [error, setError] = useState("");

  // เมื่อตั้งรหัสผ่านสำเร็จ ให้ Redirect กลับไปหน้า Login อัตโนมัติภายใน 3 วินาที
  useEffect(() => {
    if (!success) return;
    if (redirectSeconds <= 0) {
      router.replace("/");
      return;
    }
    const timer = window.setTimeout(() => {
      setRedirectSeconds((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [success, redirectSeconds, router]);

  async function handleReset(e: FormEvent) {
    e.preventDefault();
    setError("");

    if (!token.trim()) {
      setError("ไม่พบรหัสยืนยันตัวตน (Token) กรุณาขอลิงก์ตั้งรหัสผ่านใหม่อีกครั้ง");
      return;
    }

    if (newPassword.length < 6) {
      setError("รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน");
      return;
    }

    setBusy(true);

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: token.trim(),
          newPassword,
          confirmPassword,
          mode: isSetupMode ? "setup" : "reset",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "เกิดข้อผิดพลาดในการตั้งรหัสผ่าน");
      }
      setRedirectSeconds(3);
      setSuccess(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-3xl p-7 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
            <KeyRound size={21} />
          </div>
          <div>
            <span className="inline-block text-[10px] font-bold uppercase tracking-widest text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-full">
              {isSetupMode ? "FIRST-TIME SETUP · AGE GROUP" : "PASSWORD RESET"}
            </span>
          </div>
        </div>

        <h1 className="text-2xl font-extrabold text-slate-900 m-0">
          {isSetupMode ? "ตั้งรหัสผ่านเข้าใช้งานครั้งแรก" : "ตั้งรหัสผ่านใหม่"}
        </h1>
        <p className="text-sm text-slate-500 mt-1.5 mb-6 leading-relaxed">
          {isSetupMode
            ? "ยินดีต้อนรับสู่ระบบการเรียนรู้ AGE Group กรุณากำหนดรหัสผ่านที่มีความยาวอย่างน้อย 6 ตัวอักษรเพื่อเริ่มใช้งาน"
            : "กรุณากำหนดรหัสผ่านใหม่ที่มีความยาวอย่างน้อย 6 ตัวอักษร"}
        </p>

        {!token.trim() ? (
          <div className="space-y-4">
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-3 text-rose-800 text-sm">
              <AlertCircle size={20} className="text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold m-0">ลิงก์ไม่ถูกต้องหรือไม่มีรหัสยืนยัน (Token)</p>
                <p className="text-xs text-rose-700 mt-1 mb-0">
                  กรุณากลับไปที่หน้าเข้าสู่ระบบและกด &ldquo;ยังไม่มีรหัสผ่าน?&rdquo; หรือ &ldquo;ลืมรหัสผ่าน?&rdquo; เพื่อขอลิงก์ใหม่อีกครั้ง
                </p>
              </div>
            </div>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 w-full py-3.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-xl transition shadow-sm text-sm text-decoration-none"
            >
              กลับไปหน้าเข้าสู่ระบบ <ArrowRight size={17} />
            </Link>
          </div>
        ) : success ? (
          <div className="text-center py-4 space-y-4">
            <div className="inline-flex p-3.5 bg-emerald-100 rounded-full text-emerald-700">
              <CheckCircle2 size={38} />
            </div>
            <div>
              <p className="text-emerald-800 font-bold text-lg m-0">
                {isSetupMode
                  ? "ตั้งรหัสผ่านเข้าใช้งานครั้งแรกสำเร็จแล้ว!"
                  : "เปลี่ยนรหัสผ่านสำเร็จแล้ว!"}
              </p>
              <p className="text-slate-500 text-sm mt-1.5 mb-0">
                คุณสามารถใช้อีเมลและรหัสผ่านใหม่เพื่อเข้าสู่ระบบได้ทันที
              </p>
              <p className="text-xs text-emerald-700 font-semibold mt-2 mb-0">
                กำลังพากลับไปยังหน้าเข้าสู่ระบบใน {redirectSeconds} วินาที...
              </p>
            </div>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 w-full py-3.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-xl transition shadow-md text-decoration-none"
            >
              ไปหน้าเข้าสู่ระบบทันที <ArrowRight size={18} />
            </Link>
          </div>
        ) : (
          <form onSubmit={handleReset} className="space-y-4">
            {error && (
              <div className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2">
                <AlertCircle size={17} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                {isSetupMode ? "กำหนดรหัสผ่านใหม่" : "รหัสผ่านใหม่"}
              </label>
              <div className="relative">
                <Lock
                  className="absolute left-3.5 top-3.5 text-slate-400 pointer-events-none"
                  size={18}
                />
                <input
                  type={showNewPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="อย่างน้อย 6 ตัวอักษร"
                  className="w-full pl-10 pr-11 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-600 focus:border-transparent outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  className="absolute right-3 top-3 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={showNewPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                >
                  {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                ยืนยันรหัสผ่านอีกครั้ง
              </label>
              <div className="relative">
                <Lock
                  className="absolute left-3.5 top-3.5 text-slate-400 pointer-events-none"
                  size={18}
                />
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="พิมพ์รหัสผ่านใหม่อีกครั้งให้ตรงกัน"
                  className="w-full pl-10 pr-11 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-600 focus:border-transparent outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-3 top-3 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={
                    showConfirmPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"
                  }
                >
                  {showConfirmPassword ? (
                    <EyeOff size={18} />
                  ) : (
                    <Eye size={18} />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-xl transition shadow-md disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="animate-spin" size={18} />
                  <span>กำลังบันทึก...</span>
                </>
              ) : isSetupMode ? (
                "ยืนยันการตั้งรหัสผ่าน"
              ) : (
                "บันทึกรหัสผ่านใหม่"
              )}
            </button>

            <div className="pt-2 text-center">
              <Link
                href="/"
                className="text-xs font-medium text-slate-500 hover:text-emerald-700 transition"
              >
                กลับไปหน้าเข้าสู่ระบบ
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
