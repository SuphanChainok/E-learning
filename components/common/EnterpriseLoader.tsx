"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { ShieldCheck, Sparkles, Lock } from "lucide-react";

export interface EnterpriseLoaderProps {
  title?: string;
  subtitle?: string;
  logoUrl?: string;
  customMessage?: string;
}

const LOADING_STEPS = [
  "กำลังตรวจสอบสิทธิ์และการเชื่อมต่อความปลอดภัย...",
  "กำลังโหลดหลักสูตรและทรัพยากรการเรียนรู้ของคุณ...",
  "กำลังเตรียมความพร้อมพื้นที่การเรียนรู้ระดับองค์กร...",
  "พร้อมเปิดประสบการณ์การเรียนรู้...",
];

export default function EnterpriseLoader({
  title = "AGE Group Academy",
  subtitle = "Enterprise Learning & Talent Development",
  logoUrl = "/images/logos/age-logo.png",
  customMessage,
}: EnterpriseLoaderProps) {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setStepIndex((prev) => (prev + 1) % LOADING_STEPS.length);
    }, 1800);
    return () => clearInterval(interval);
  }, []);

  const currentMessage = customMessage || LOADING_STEPS[stepIndex];

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 relative overflow-hidden select-none p-4">
      {/* Background Ambient Glows & Tech Grid */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff06_1px,transparent_1px),linear-gradient(to_bottom,#ffffff06_1px,transparent_1px)] bg-[size:36px_36px] pointer-events-none" />
      <div className="absolute top-1/4 left-1/3 w-80 sm:w-96 h-80 sm:h-96 bg-emerald-500/15 rounded-full blur-[100px] pointer-events-none animate-pulse" />
      <div className="absolute bottom-1/4 right-1/3 w-72 sm:w-80 h-72 sm:h-80 bg-teal-500/10 rounded-full blur-[90px] pointer-events-none" />

      {/* Glassmorphism Card */}
      <div className="relative z-10 w-full max-w-md mx-auto p-8 sm:p-10 rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/10 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] flex flex-col items-center text-center">
        
        {/* Orbital Logo Container */}
        <div className="relative mb-6">
          {/* Outer Dashed Orbit Ring */}
          <div
            className="absolute -inset-4 rounded-3xl border border-dashed border-emerald-400/40 pointer-events-none"
            style={{ animation: "enterpriseSpinSlow 12s linear infinite" }}
          />
          {/* Middle Pulse Ring */}
          <div
            className="absolute -inset-1.5 rounded-2xl bg-gradient-to-r from-emerald-500/30 via-teal-400/20 to-emerald-600/30 blur-md pointer-events-none"
            style={{ animation: "enterpriseGlow 2.5s ease-in-out infinite" }}
          />

          {/* Logo Box */}
          <div className="relative w-20 h-20 sm:w-22 sm:h-22 rounded-2xl bg-white p-2.5 shadow-2xl flex items-center justify-center border border-white/80">
            {logoUrl && logoUrl.startsWith("data:") ? (
              <img
                src={logoUrl}
                alt={title}
                className="w-full h-full object-contain"
              />
            ) : (
              <Image
                src={logoUrl || "/images/logos/age-logo.png"}
                alt={title}
                width={68}
                height={68}
                className="w-full h-full object-contain"
                priority
              />
            )}
          </div>

          {/* Sparkle Badge */}
          <div className="absolute -bottom-2 -right-2 w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-lg border-2 border-slate-900">
            <Sparkles size={12} className="animate-spin" style={{ animationDuration: "6s" }} />
          </div>
        </div>

        {/* Brand Information */}
        <h2 className="text-white font-extrabold text-xl sm:text-2xl tracking-tight leading-snug">
          {title}
        </h2>
        <p className="text-emerald-400/90 text-[11px] sm:text-xs font-bold tracking-widest uppercase mt-1">
          {subtitle}
        </p>

        {/* Dynamic Progress Indicator Bar */}
        <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden mt-8 relative">
          <div
            className="absolute inset-y-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_rgba(52,211,153,0.8)]"
            style={{ animation: "enterpriseShimmer 1.8s ease-in-out infinite" }}
          />
        </div>

        {/* Real-time Status Message */}
        <div className="mt-4 flex items-center justify-center gap-2 text-slate-300 text-xs sm:text-sm font-medium transition-all duration-300 min-h-[24px]">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
          <span className="truncate">{currentMessage}</span>
        </div>

        {/* Enterprise Security Footer */}
        <div className="mt-8 pt-5 border-t border-white/[0.08] w-full flex items-center justify-center gap-1.5 text-[11px] text-slate-400 font-medium">
          <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
          <span>Enterprise Grade Security</span>
          <span className="text-slate-600">•</span>
          <span className="flex items-center gap-1 text-slate-400">
            <Lock size={10} className="shrink-0" /> TLS 1.3
          </span>
        </div>
      </div>
    </div>
  );
}
