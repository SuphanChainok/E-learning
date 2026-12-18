"use client";

import { useState } from "react";

export interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  initialsLength?: 1 | 2;
  className?: string;
  imgClassName?: string;
  alt?: string;
}

export function getAvatarInitials(
  name?: string | null,
  length: 1 | 2 = 1,
): string {
  const clean = String(name || "").trim();
  if (!clean) return "U";
  if (length === 1) {
    return clean.charAt(0).toUpperCase();
  }
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

/**
 * คอมโพเนนต์แสดงรูปโปรไฟล์ผู้ใช้งานแบบวงกลม (object-cover)
 * หากไม่มีรูป (avatarUrl ว่าง) หรือโหลดรูปไม่สำเร็จ จะ Fallback กลับไปแสดงตัวอักษรย่อชื่อโดยอัตโนมัติ
 */
export default function UserAvatar({
  src,
  name,
  initialsLength = 1,
  className = "w-8 h-8 bg-emerald-100 text-emerald-800 text-xs font-bold",
  imgClassName = "",
  alt,
}: UserAvatarProps) {
  const cleanSrc = typeof src === "string" ? src.trim() : "";
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(cleanSrc) && failedSrc !== cleanSrc;
  const initials = getAvatarInitials(name, initialsLength);

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 select-none ${className}`}
    >
      {showImage ? (
        <img
          src={cleanSrc}
          alt={alt || name || "รูปโปรไฟล์"}
          onError={() => setFailedSrc(cleanSrc)}
          className={`w-full h-full object-cover rounded-full block ${imgClassName}`}
        />
      ) : (
        initials
      )}
    </span>
  );
}
