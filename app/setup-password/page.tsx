"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Mail,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  KeyRound,
  AlertCircle,
} from "lucide-react";

export default function SetupPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setErrorCode(null);
    setMessage("");

    try {
      const res = await fetch("/api/auth/first-time-setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "bypass-tunnel-reminder": "true",
        },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorCode(data.code || null);
        throw new Error(
          data.error || "ไม่สามารถส่งลิงก์ตั้งรหัสผ่านได้ กรุณาลองใหม่อีกครั้ง",
        );
      }
      setMessage(
        data.message ||
          "ส่งลิงก์ตั้งรหัสผ่านไปที่อีเมลของคุณแล้ว กรุณาตรวจสอบกล่องข้อความหรือโฟลเดอร์สแปม",
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-3xl p-7 sm:p-8 shadow-sm">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-700 mb-6 transition text-decoration-none"
        >
          <ArrowLeft size={16} /> กลับสู่หน้าเข้าสู่ระบบ
        </Link>

        <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center mb-4">
          <KeyRound size={21} />
        </div>

        <h1 className="text-2xl font-extrabold text-slate-900 m-0">
          ตั้งรหัสผ่านสำหรับเข้าใช้งานครั้งแรก
        </h1>
        <p className="text-sm text-slate-500 mt-1.5 mb-6 leading-relaxed">
          สำหรับพนักงานที่ผู้ดูแลระบบสร้างบัญชีไว้ให้แล้ว กรอกอีเมลบริษัทเพื่อรับลิงก์ตั้งรหัสผ่านทางอีเมล
        </p>

        {message ? (
          <div className="space-y-4">
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-3 text-emerald-900 text-sm">
              <CheckCircle2
                className="flex-shrink-0 mt-0.5 text-emerald-600"
                size={20}
              />
              <div>
                <p className="m-0 font-semibold">{message}</p>
                <p className="m-0 mt-1 text-xs text-emerald-700">
                  ลิงก์มีอายุการใช้งาน 30 นาที
                </p>
              </div>
            </div>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 w-full py-3.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-xl transition text-sm text-decoration-none"
            >
              กลับไปหน้าเข้าสู่ระบบ
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3.5 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5"
              >
                <AlertCircle
                  size={17}
                  className="text-rose-600 shrink-0 mt-0.5"
                />
                <div className="space-y-1.5">
                  <p className="m-0 font-medium">{error}</p>
                  {errorCode === "ALREADY_SET" && (
                    <Link
                      href="/forgot-password"
                      className="inline-block text-xs font-bold text-emerald-700 hover:underline"
                    >
                      ไปที่หน้า ลืมรหัสผ่าน? →
                    </Link>
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                อีเมลบริษัท
              </label>
              <div className="relative">
                <Mail
                  className="absolute left-3.5 top-3.5 text-slate-400 pointer-events-none"
                  size={18}
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@aag.ac.th หรือ user@age.co.th"
                  disabled={busy}
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-600 outline-none transition"
                />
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
                  <span>กำลังส่งลิงก์...</span>
                </>
              ) : (
                "ส่งลิงก์ตั้งรหัสผ่านไปยังอีเมล"
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
