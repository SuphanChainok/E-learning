"use client";
import { useState, useEffect, type FormEvent } from "react";
import Image from "next/image";
import {
  ArrowUpRight,
  ArrowRight,
  Leaf,
  Sparkles,
  CheckCircle2,
  Mail,
  User as UserIcon,
  KeyRound,
  X,
  Loader2,
  AlertCircle,
} from "lucide-react";

export interface LoginViewProps {
  adminPasswordMode: boolean;
  setAdminPasswordMode: (mode: boolean) => void;
  otpStep: "email" | "otp";
  setOtpStep: (step: "email" | "otp") => void;
  otpEmail: string;
  setOtpEmail: (email: string) => void;
  otpCode: string;
  setOtpCode: (code: string) => void;
  otpResendCountdown: number;
  otpExpireCountdown: number;
  otpInfoMessage: string;
  setOtpInfoMessage: (msg: string) => void;
  error: string;
  setError: (err: string) => void;
  busy: boolean;
  demo: boolean;
  fallback: boolean;
  dbError?: string | null;
  handleAdminPasswordLogin: (e: FormEvent<HTMLFormElement>) => void | Promise<void>;
  handleSendOtp: (e: FormEvent<HTMLFormElement>) => void | Promise<void>;
  handleVerifyOtp: (e: FormEvent<HTMLFormElement>) => void | Promise<void>;
  requestOtpForEmail: (email: string) => void | Promise<void>;
}

export default function LoginView({
  error,
  busy,
  demo,
  fallback,
  dbError,
  handleAdminPasswordLogin,
}: LoginViewProps) {
  const [loginEmail, setLoginEmail] = useState("");
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [setupEmail, setSetupEmail] = useState("");
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupSuccess, setSetupSuccess] = useState("");
  const [setupError, setSetupError] = useState("");
  const [setupErrorCode, setSetupErrorCode] = useState<string | null>(null);

  useEffect(() => {
    if (!setupModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSetupModalOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [setupModalOpen]);

  function openFirstTimeSetupModal() {
    const trimmed = loginEmail.trim();
    setSetupEmail(trimmed.includes("@") ? trimmed : "");
    setSetupError("");
    setSetupErrorCode(null);
    setSetupSuccess("");
    setSetupModalOpen(true);
  }

  async function handleFirstTimeSetupSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const targetEmail = setupEmail.trim();
    if (!targetEmail) {
      setSetupError("กรุณากรอกอีเมลบริษัทของคุณ");
      return;
    }

    setSetupBusy(true);
    setSetupError("");
    setSetupErrorCode(null);
    setSetupSuccess("");

    try {
      const res = await fetch("/api/auth/first-time-setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "bypass-tunnel-reminder": "true",
        },
        body: JSON.stringify({ email: targetEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSetupErrorCode(data.code || null);
        throw new Error(
          data.error || "ไม่สามารถส่งลิงก์ตั้งรหัสผ่านได้ กรุณาลองใหม่อีกครั้ง",
        );
      }
      setSetupSuccess(
        data.message ||
          "ส่งลิงก์ตั้งรหัสผ่านไปที่อีเมลของคุณแล้ว กรุณาตรวจสอบกล่องข้อความหรือโฟลเดอร์สแปม",
      );
    } catch (err: unknown) {
      setSetupError(err instanceof Error ? err.message : String(err));
    } finally {
      setSetupBusy(false);
    }
  }

  return (
    <div className="login-split-layout flex min-h-screen w-full">
      {/* Left Panel (50%) - Hero image + welcome text */}
      <section
        className="login-left-hero relative hidden md:flex md:w-1/2 bg-[#004b2b] items-center justify-center overflow-hidden"
        style={{ position: "relative", overflow: "hidden" }}
      >
        <Image
          src="/images/age-showroom-login.jpg"
          alt="โชว์รูมและบรรยากาศการทำงานของ AGE Group"
          fill
          loading="lazy"
          sizes="(max-width: 768px) 1vw, 50vw"
          className="login-hero-bg-img absolute inset-0 w-full h-full object-cover z-0"
        />
        <div
          aria-hidden="true"
          className="login-left-overlay absolute inset-0 bg-gradient-to-r from-[#004b2b] via-[#004b2b]/60 to-transparent z-10"
        />

        <div className="login-left-content relative z-20 w-full p-12 lg:p-20 text-white">
          <div className="brand light mb-12 flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-white p-1.5 flex items-center justify-center shadow-md">
              <Image
                src="/images/logos/age-logo.png"
                alt="AGE Group"
                width={42}
                height={42}
                className="w-full h-full object-contain"
                priority
              />
            </div>
            <span className="brand-copy">
              <span className="brand-title">
                AGE <span>Group</span>
              </span>
              <small>AGE GROUP · LEARNING SPACE</small>
            </span>
          </div>

          <span className="login-hero-kicker block text-[11px] font-bold tracking-[0.2em] text-[#F3C65F]">
            AGE GROUP · A LITTLE LEARNING. A BIG DIFFERENCE.
          </span>
          <h1 className="login-hero-heading mt-5 mb-4 text-4xl font-bold leading-[1.5] tracking-tight text-white drop-shadow-lg lg:text-5xl lg:leading-[1.5]">
            พื้นที่เล็ก ๆ
            <br />
            เพื่อการเติบโต
            <br />
            <em className="not-italic text-[#F3C65F]">ที่ยิ่งใหญ่ของคุณ.</em>
          </h1>
          <p className="login-hero-subcopy m-0 text-base text-white/90 drop-shadow">
            เติมความรู้ สร้างทักษะ และก้าวไปข้างหน้า
            <br />
            ด้วยกันกับพวกเราชาว AGE Group
          </p>

          <div className="login-glass-card mt-8 inline-flex max-w-md items-center gap-4 rounded-2xl border border-white/20 bg-white/10 p-5 shadow-xl backdrop-blur-md">
            <Image
              src="/images/age-showroom-feature.jpg"
              alt="โชว์รูมรถยนต์ AGE Group"
              width={80}
              height={58}
              loading="lazy"
              className="login-glass-thumb h-[58px] w-20 rounded-xl border border-white/25 object-cover"
            />
            <div>
              <strong className="block text-sm text-[#F3C65F]">
                AGE Group Excellence
              </strong>
              <small className="mt-0.5 block text-xs leading-relaxed text-white/85">
                ยกระดับมาตรฐานการบริการและความเชี่ยวชาญของทีมงานทุกคน
              </small>
            </div>
          </div>

          <span className="login-hero-footer mt-12 flex items-center gap-2.5 text-[10px] font-bold tracking-[0.2em] text-[#F3C65F]">
            <Sparkles size={14} /> AGE GROUP · GROW TOGETHER, GO FURTHER{" "}
            <ArrowUpRight size={16} />
          </span>
        </div>
      </section>

      {/* Right Panel (50%) - Botanical Emerald Login Form */}
      <section className="relative w-full md:w-1/2 min-h-screen flex items-center justify-center bg-[#f7faf8] p-5 sm:p-10 overflow-hidden">
        {/* Decorative Botanical Leaf Line-Art (Top-Right & Bottom Corners) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 220 260"
          fill="none"
          className="pointer-events-none select-none absolute -top-4 -right-6 w-44 sm:w-52 text-emerald-800/35"
        >
          <path
            d="M195 10 C155 65, 130 130, 125 230"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M172 52 C140 30, 118 40, 108 62 C136 72, 160 66, 172 52 Z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path
            d="M150 105 C185 88, 206 104, 212 128 C184 134, 162 124, 150 105 Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path
            d="M142 138 C105 122, 82 138, 72 162 C104 170, 130 158, 142 138 Z"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path
            d="M132 186 C168 176, 192 192, 198 214 C168 218, 144 206, 132 186 Z"
            fill="currentColor"
            fillOpacity="0.12"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>

        <svg
          aria-hidden="true"
          viewBox="0 0 220 220"
          fill="none"
          className="pointer-events-none select-none absolute -bottom-8 -left-8 w-44 sm:w-52 text-emerald-800/30"
        >
          <path
            d="M18 210 C55 155, 80 105, 92 24"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M52 155 C20 140, 8 118, 12 94 C38 106, 52 130, 52 155 Z"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M68 118 C104 106, 126 118, 134 142 C106 146, 82 136, 68 118 Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M84 68 C58 50, 52 28, 62 10 C84 26, 92 48, 84 68 Z"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>

        <svg
          aria-hidden="true"
          viewBox="0 0 180 180"
          fill="none"
          className="pointer-events-none select-none absolute -bottom-6 -right-6 w-36 sm:w-44 text-emerald-800/25"
        >
          <path
            d="M165 170 C130 120, 108 78, 100 18"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M126 112 C94 100, 74 112, 66 134 C94 138, 114 128, 126 112 Z"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path
            d="M112 72 C142 58, 160 70, 166 92 C140 96, 122 86, 112 72 Z"
            fill="currentColor"
            fillOpacity="0.12"
            stroke="currentColor"
            strokeWidth="1.4"
          />
        </svg>

        <div className="relative z-10 w-full max-w-[440px]">
          {/* Mobile Brand Header */}
          <div className="mb-5 md:hidden flex items-center gap-3 px-1">
            <div className="w-11 h-11 rounded-xl bg-white border border-slate-200/80 p-1.5 flex items-center justify-center shadow-xs shrink-0">
              <Image
                src="/images/logos/age-logo.png"
                alt="AGE Group"
                width={38}
                height={38}
                className="w-full h-full object-contain"
                priority
              />
            </div>
            <div className="min-w-0">
              <div className="text-lg font-extrabold tracking-tight leading-tight">
                <span className="text-slate-900">AGE </span>
                <span className="text-emerald-700">Group</span>
              </div>
              <small className="block text-[10px] font-bold tracking-[0.16em] text-slate-400 uppercase mt-0.5">
                AGE GROUP · LEARNING SPACE
              </small>
            </div>
          </div>

          {/* Botanical Gradient Login Card */}
          <div
            className="relative w-full rounded-[2rem] p-7 sm:p-9 shadow-[0_24px_60px_-14px_rgba(6,78,59,0.28)] border border-emerald-900/10 overflow-hidden"
            style={{
              background:
                "linear-gradient(168deg, #567d46 0%, #1c6244 26%, #0c4d3e 54%, #a8cbb8 84%, #eef5f0 100%)",
            }}
          >
            {/* Subtle Silk Wave Graphic Accent inside Card */}
            <svg
              aria-hidden="true"
              viewBox="0 0 320 220"
              fill="none"
              className="pointer-events-none select-none absolute top-0 right-0 w-64 h-48 opacity-20"
            >
              <path
                d="M90 -10 C150 45, 210 10, 310 75 M120 -10 C180 65, 220 35, 325 110 M150 -10 C205 85, 235 65, 330 145 M180 -10 C230 105, 250 95, 330 180"
                stroke="#ffffff"
                strokeWidth="1.2"
              />
            </svg>

            <div className="relative z-10">
              <span className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/95 px-3.5 py-1.5 text-[10px] sm:text-[11px] font-bold tracking-widest text-[#064e3b] shadow-xs">
                <Leaf size={13} className="text-emerald-700" />
                AGE Group LMS
              </span>

              <h2 className="mt-0 mb-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-white drop-shadow-xs">
                E learning AGE Group
              </h2>
              <p className="mt-0 mb-6 text-xs sm:text-sm text-white/85 leading-relaxed">
                กรอก User ID หรืออีเมล และรหัสผ่านของคุณเพื่อเข้าสู่ระบบการเรียนรู้
              </p>

              {error && (
                <div
                  role="alert"
                  className="mb-5 p-3.5 rounded-xl bg-rose-50/95 border border-rose-200 text-rose-800 text-xs sm:text-sm font-medium flex items-start gap-2 shadow-xs"
                >
                  <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form
                key="main-password-login-form"
                onSubmit={handleAdminPasswordLogin}
              >
                {/* ช่อง User ID หรือ อีเมล */}
                <div>
                  <label
                    htmlFor="login-email-input"
                    className="block text-sm font-semibold text-white mb-2"
                  >
                    User ID หรือ อีเมล
                  </label>
                  <div className="relative">
                    <UserIcon
                      size={18}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none"
                    />
                    <input
                      id="login-email-input"
                      name="identifier"
                      type="text"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="เช่น emp001, somchai.j หรือ name@age.co.th"
                      required
                      autoComplete="username"
                      disabled={busy}
                      className="w-full pl-11 pr-4 py-3.5 rounded-xl bg-white/90 hover:bg-white/95 focus:bg-white border border-white/60 text-sm sm:text-base text-gray-900 placeholder:text-gray-500 shadow-xs focus:ring-2 focus:ring-emerald-300 focus:outline-none transition-all disabled:opacity-60"
                    />
                  </div>
                </div>

                {/* ช่องรหัสผ่าน พร้อมปุ่ม "ยังไม่มีรหัสผ่าน?" ฝังด้านขวาในช่อง */}
                <div className="mt-4">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label
                      htmlFor="login-password-input"
                      className="block text-sm font-semibold text-white m-0"
                    >
                      รหัสผ่าน
                    </label>
                    <a
                      href="/forgot-password"
                      className="text-xs font-semibold text-emerald-100 hover:text-white hover:underline transition-colors"
                    >
                      ลืมรหัสผ่าน?
                    </a>
                  </div>

                  <div className="relative">
                    <KeyRound
                      size={18}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none"
                    />
                    <input
                      id="login-password-input"
                      name="password"
                      type="password"
                      placeholder="กรอกรหัสผ่านของคุณ"
                      required
                      autoComplete="current-password"
                      disabled={busy}
                      className="w-full pl-11 pr-[140px] sm:pr-[152px] py-3.5 rounded-xl bg-white/90 hover:bg-white/95 focus:bg-white border border-white/60 text-sm sm:text-base text-gray-900 placeholder:text-gray-500 shadow-xs focus:ring-2 focus:ring-emerald-300 focus:outline-none transition-all disabled:opacity-60"
                    />

                    {/* ปุ่มตั้งรหัสผ่านครั้งแรกฝังด้านขวาในช่องรหัสผ่าน */}
                    <button
                      type="button"
                      onClick={openFirstTimeSetupModal}
                      disabled={busy}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg bg-white hover:bg-emerald-50 text-emerald-950 text-xs font-bold shadow-xs border border-emerald-200/80 ring-1 ring-inset ring-emerald-200/70 transition-all cursor-pointer whitespace-nowrap disabled:opacity-60"
                      title="ตั้งรหัสผ่านสำหรับเข้าใช้งานครั้งแรก"
                    >
                      <KeyRound
                        size={13}
                        className="text-emerald-700 shrink-0"
                      />
                      <span>ยังไม่มีรหัสผ่าน?</span>
                    </button>
                  </div>
                </div>

                {/* ปุ่มเข้าสู่ระบบ */}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full mt-6 py-3.5 px-5 rounded-xl bg-gradient-to-r from-[#1f8a4c] via-[#0e6b3d] to-[#023c20] hover:from-[#249a56] hover:to-[#034a28] text-white text-base sm:text-lg font-bold shadow-[0_14px_28px_-8px_rgba(2,60,32,0.6)] hover:shadow-[0_18px_32px_-8px_rgba(2,60,32,0.7)] hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 disabled:hover:translate-y-0"
                >
                  <span>{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</span>
                  <ArrowRight size={20} />
                </button>
              </form>

              {/* ลิงก์ช่วยเหลือด้านล่าง */}
              <div className="mt-7 pt-4 border-t border-emerald-950/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-emerald-950/80">
                  มีปัญหาในการเข้าสู่ระบบ?{" "}
                  <button
                    type="button"
                    onClick={openFirstTimeSetupModal}
                    className="font-bold text-emerald-950 hover:text-emerald-700 hover:underline bg-transparent p-0 cursor-pointer"
                  >
                    ติดต่อฝ่ายสนับสนุน
                  </button>
                </span>
                <a
                  href="/forgot-password"
                  className="font-bold text-emerald-950 hover:text-emerald-700 hover:underline"
                >
                  รีเซ็ตรหัสผ่าน →
                </a>
              </div>

              {demo && (
                <div className="mt-5 rounded-xl border border-dashed border-emerald-900/20 bg-white/80 backdrop-blur-xs p-3.5 text-emerald-950/80">
                  <b className="text-xs text-emerald-950">
                    {fallback
                      ? "ฐานข้อมูลไม่พร้อม · ใช้ข้อมูลสาธิตชั่วคราว"
                      : "โหมดสาธิต · ข้อมูลรีเซ็ตเมื่อรีสตาร์ต"}
                  </b>
                  <p className="mt-1.5 mb-0 break-words text-[11px] leading-relaxed">
                    อีเมลผู้เรียน: learner@aag.demo (รหัส: Learn@12345)
                    <br />
                    อีเมลผู้ดูแล: admin@aag.ac.th (รหัส: admin123456) หรือ admin@aag.demo (รหัส: Admin@12345)
                    {fallback && (
                      <>
                        <br />
                        ความคืบหน้าชั่วคราวจะไม่บันทึกลงฐานข้อมูลจริง
                        {dbError && (
                          <span className="block mt-1 font-mono text-[11px] text-rose-700 break-all">
                            ข้อผิดพลาด: {dbError}
                          </span>
                        )}
                      </>
                    )}
                  </p>
                </div>
              )}
            </div>
          </div>

          <small className="mt-5 block text-center text-[11px] text-gray-500">
            © {new Date().getFullYear()} AGE Group เติบโตไปด้วยกันทุกวัน
          </small>
        </div>
      </section>

      {/* Modal ตั้งรหัสผ่านสำหรับเข้าใช้งานครั้งแรก */}
      {setupModalOpen && (
        <div
          className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="first-time-setup-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSetupModalOpen(false);
          }}
        >
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-emerald-100 p-6 sm:p-7 relative animate-in zoom-in-95 duration-150">
            <button
              type="button"
              onClick={() => setSetupModalOpen(false)}
              aria-label="ปิดหน้าต่าง"
              className="absolute top-4 right-4 w-8 h-8 rounded-xl bg-gray-50 hover:bg-gray-100 text-gray-400 hover:text-gray-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X size={17} />
            </button>

            <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center mb-4">
              <KeyRound size={21} />
            </div>

            <h3
              id="first-time-setup-title"
              className="m-0 text-xl font-extrabold text-gray-900"
            >
              ตั้งรหัสผ่านสำหรับเข้าใช้งานครั้งแรก
            </h3>
            <p className="m-0 mt-1.5 text-xs sm:text-sm text-gray-500 leading-relaxed">
              สำหรับพนักงานที่ผู้ดูแลระบบสร้างบัญชีให้แล้ว กรุณากรอกอีเมลบริษัทเพื่อรับลิงก์ตั้งรหัสผ่านทางอีเมล
            </p>

            {setupSuccess ? (
              <div className="mt-5 space-y-4">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-3 text-emerald-900 text-sm">
                  <CheckCircle2
                    size={20}
                    className="text-emerald-600 shrink-0 mt-0.5"
                  />
                  <div className="leading-relaxed">
                    <p className="m-0 font-semibold">{setupSuccess}</p>
                    <p className="m-0 mt-1 text-xs text-emerald-700">
                      ลิงก์มีอายุการใช้งาน 30 นาที
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSetupModalOpen(false)}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  ตกลง กลับไปหน้าเข้าสู่ระบบ
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleFirstTimeSetupSubmit}
                className="mt-5 space-y-4"
              >
                {setupError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-2.5"
                  >
                    <AlertCircle
                      size={17}
                      className="text-rose-600 shrink-0 mt-0.5"
                    />
                    <div className="space-y-1.5">
                      <p className="m-0 font-medium">{setupError}</p>
                      {setupErrorCode === "ALREADY_SET" && (
                        <a
                          href="/forgot-password"
                          className="inline-block text-xs font-bold text-emerald-700 hover:underline"
                        >
                          ไปที่หน้า ลืมรหัสผ่าน? →
                        </a>
                      )}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                    อีเมลบริษัท
                  </label>
                  <div className="relative">
                    <Mail
                      size={17}
                      className="absolute left-3.5 top-3.5 text-gray-400 pointer-events-none"
                    />
                    <input
                      type="email"
                      required
                      autoFocus
                      value={setupEmail}
                      onChange={(e) => setSetupEmail(e.target.value)}
                      placeholder="name@aag.ac.th หรือ user@age.co.th"
                      disabled={setupBusy}
                      className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:bg-white focus:ring-2 focus:ring-emerald-700 focus:border-transparent outline-none transition"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setSetupModalOpen(false)}
                    disabled={setupBusy}
                    className="px-4 py-3 rounded-xl bg-white hover:bg-gray-50 text-gray-600 border border-gray-200 ring-1 ring-inset ring-gray-200 text-sm font-semibold transition-colors cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={setupBusy}
                    className="flex-1 py-3 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold shadow-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {setupBusy ? (
                      <>
                        <Loader2 size={17} className="animate-spin" />
                        <span>กำลังส่งลิงก์...</span>
                      </>
                    ) : (
                      <span>ส่งลิงก์ตั้งรหัสผ่านไปยังอีเมล</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
