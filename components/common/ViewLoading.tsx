import Image from "next/image";

export interface ViewLoadingProps {
  text?: string;
  subtext?: string;
  showLogo?: boolean;
}

export default function ViewLoading({
  text = "กำลังเตรียมข้อมูลแดชบอร์ด...",
  subtext = "กรุณารอสักครู่ ระบบกำลังจัดเตรียมข้อมูลสำหรับคุณ",
  showLogo = true,
}: ViewLoadingProps) {
  return (
    <div className="w-full min-h-[60vh] flex flex-col items-center justify-center p-6 animate-fade-in select-none">
      {/* 2. ดีไซน์ตัวโหลด: แอนิเมชันวงแหวนหมุน (Modern Spinner) */}
      <div className="relative w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center">
        {/* ขอบวงแหวนสีเทาอ่อน (Base Ring) */}
        <div className="absolute inset-0 rounded-full border-4 border-gray-100" />
        
        {/* ขอบด้านบนเป็นสีเขียวหลักขององค์กร (Green Ring) */}
        <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-green-600 border-r-emerald-500 rounded-full animate-spin" />

        {/* 4. ทางเลือก: โลโก้ตรงกลางพร้อมเอฟเฟกต์ pulse นุ่มนวล */}
        {showLogo && (
          <div className="relative w-8 h-8 rounded-xl bg-white shadow-xs p-1 flex items-center justify-center animate-pulse">
            <Image
              src="/images/logos/age-logo.png"
              alt="Logo"
              width={24}
              height={24}
              className="w-full h-full object-contain"
            />
          </div>
        )}
      </div>

      {/* 3. ข้อความประกอบ (Loading Text พร้อม animate-pulse) */}
      <h3 className="mt-5 text-sm sm:text-base font-bold text-gray-500 animate-pulse tracking-tight">
        {text}
      </h3>
      {subtext && (
        <p className="mt-1 text-xs text-gray-400 animate-pulse">
          {subtext}
        </p>
      )}
    </div>
  );
}
