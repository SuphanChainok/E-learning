"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  Camera,
  Trash2,
  Upload,
  Check,
  X,
  Loader2,
  AlertCircle,
  Sparkles,
  User as UserIcon,
} from "lucide-react";
import {
  type AvatarSource,
  type PublicUser,
  normalizeAvatarSource,
} from "../../lib/types";
import UserAvatar from "../common/UserAvatar";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const ALLOWED_EXT_RE = /\.(jpg|jpeg|png|webp)$/i;

export interface AvatarManagerProps {
  user: PublicUser;
  onAvatarUpdated: (avatarUrl: string, avatarSource: AvatarSource) => void;
  compact?: boolean;
}

function getAuthTokenHeaders(): Record<string, string> {
  const token =
    typeof window !== "undefined"
      ? window.localStorage.getItem("aag_auth_token") || ""
      : "";
  return {
    "bypass-tunnel-reminder": "true",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function getAvatarSourceMeta(
  avatarUrl?: string | null,
  avatarSource?: AvatarSource,
): { label: string; badgeClass: string; kind: AvatarSource } {
  const hasImage = Boolean(avatarUrl && avatarUrl.trim());
  const source = normalizeAvatarSource(avatarSource);
  if (hasImage && source === "microsoft") {
    return {
      kind: "microsoft",
      label: "รูปจากบัญชี Microsoft",
      badgeClass:
        "bg-sky-50 text-sky-700 border-sky-200/80",
    };
  }
  if (hasImage && source === "custom") {
    return {
      kind: "custom",
      label: "รูปที่อัปโหลดเอง",
      badgeClass:
        "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    };
  }
  return {
    kind: "none",
    label: "ใช้ตัวอักษรย่อชื่อ",
    badgeClass:
      "bg-slate-100 text-slate-600 border-slate-200/80",
  };
}

export default function AvatarManager({
  user,
  onAvatarUpdated,
  compact = false,
}: AvatarManagerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const currentAvatarUrl = typeof user.avatarUrl === "string" ? user.avatarUrl.trim() : "";
  const sourceMeta = getAvatarSourceMeta(currentAvatarUrl, user.avatarSource);
  const busy = uploading || deleting;

  function clearPendingSelection() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setStatusMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validMime = !file.type || ALLOWED_MIME_TYPES.has(file.type.toLowerCase());
    const validExt = ALLOWED_EXT_RE.test(file.name);
    if (!validMime || !validExt) {
      setStatusMsg({
        type: "error",
        text: "รองรับเฉพาะไฟล์รูปภาพ .jpg, .jpeg, .png และ .webp เท่านั้น",
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setStatusMsg({
        type: "error",
        text: "ขนาดไฟล์รูปภาพต้องไม่เกิน 5MB กรุณาเลือกไฟล์ที่มีขนาดเล็กลง",
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleConfirmUpload() {
    if (!selectedFile || busy) return;
    setUploading(true);
    setStatusMsg(null);

    try {
      const formData = new FormData();
      formData.append("avatar", selectedFile);

      const res = await fetch("/api/user/avatar", {
        method: "POST",
        credentials: "same-origin",
        headers: getAuthTokenHeaders(),
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "อัปโหลดรูปโปรไฟล์ไม่สำเร็จ");
      }

      const nextUrl = String(data.avatarUrl || "");
      const nextSource = normalizeAvatarSource(data.avatarSource || "custom");
      clearPendingSelection();
      onAvatarUpdated(nextUrl, nextSource);
      setStatusMsg({
        type: "success",
        text: "อัปเดตรูปโปรไฟล์เรียบร้อยแล้ว",
      });
    } catch (err) {
      setStatusMsg({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดในการอัปโหลดรูปโปรไฟล์",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteAvatar() {
    if (!currentAvatarUrl || busy) return;
    setDeleting(true);
    setStatusMsg(null);

    try {
      const res = await fetch("/api/user/avatar", {
        method: "DELETE",
        credentials: "same-origin",
        headers: getAuthTokenHeaders(),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "ลบรูปโปรไฟล์ไม่สำเร็จ");
      }

      clearPendingSelection();
      onAvatarUpdated("", "none");
      setStatusMsg({
        type: "success",
        text: "ลบรูปโปรไฟล์เรียบร้อยแล้ว",
      });
    } catch (err) {
      setStatusMsg({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดในการลบรูปโปรไฟล์",
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className={
        compact
          ? "rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-3"
          : "w-full space-y-3"
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
        className="hidden"
        aria-label="เลือกไฟล์รูปโปรไฟล์"
      />

      <div
        className={
          compact
            ? "flex items-center gap-3.5"
            : "flex flex-col items-center text-center gap-3"
        }
      >
        {/* วงกลมแสดงตัวอย่างรูป (ก่อนอัปโหลด / รูปปัจจุบัน) */}
        <div className="relative shrink-0">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="ตัวอย่างรูปโปรไฟล์ใหม่"
              className={
                (compact ? "w-16 h-16" : "w-24 h-24") +
                " rounded-full object-cover border-4 border-emerald-500 shadow-md block"
              }
            />
          ) : (
            <UserAvatar
              src={currentAvatarUrl}
              name={user.name}
              initialsLength={2}
              className={
                (compact
                  ? "w-16 h-16 text-xl border-2 border-white shadow-sm"
                  : "w-24 h-24 text-3xl border-4 border-white shadow-md") +
                " bg-gradient-to-br from-emerald-600 to-teal-800 text-white font-bold"
              }
            />
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            title="เปลี่ยนรูปโปรไฟล์"
            aria-label="เปลี่ยนรูปโปรไฟล์"
            className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white border-2 border-white shadow-sm flex items-center justify-center transition cursor-pointer disabled:opacity-50"
          >
            <Camera size={13} />
          </button>
        </div>

        <div className={compact ? "min-w-0 flex-1 space-y-1.5" : "w-full space-y-2"}>
          {/* ป้ายสถานะแหล่งที่มาของรูป */}
          <div
            className={
              "flex flex-wrap items-center gap-1.5 " +
              (compact ? "" : "justify-center")
            }
          >
            {previewUrl ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                <Sparkles size={11} className="shrink-0" />
                <span>ตัวอย่างรูปใหม่ (รอการยืนยัน)</span>
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${sourceMeta.badgeClass}`}
              >
                <UserIcon size={11} className="shrink-0" />
                <span>{sourceMeta.label}</span>
              </span>
            )}
          </div>

          {/* ปุ่มจัดการรูปโปรไฟล์ */}
          {previewUrl ? (
            <div
              className={
                "flex flex-wrap items-center gap-2 " +
                (compact ? "" : "justify-center")
              }
            >
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmUpload()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                {uploading ? (
                  <>
                    <Loader2 size={13} className="animate-spin shrink-0" />
                    <span>กำลังอัปโหลด...</span>
                  </>
                ) : (
                  <>
                    <Check size={13} className="shrink-0" />
                    <span>บันทึกรูปนี้</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={clearPendingSelection}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              >
                <X size={13} className="shrink-0" />
                <span>ยกเลิก</span>
              </button>
            </div>
          ) : (
            <div
              className={
                "flex flex-wrap items-center gap-2 " +
                (compact ? "" : "justify-center")
              }
            >
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold shadow-2xs transition cursor-pointer disabled:opacity-50"
              >
                <Upload size={13} className="shrink-0" />
                <span>อัปโหลดรูปโปรไฟล์</span>
              </button>

              {currentAvatarUrl && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDeleteAvatar()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-semibold shadow-2xs transition cursor-pointer disabled:opacity-50"
                >
                  {deleting ? (
                    <>
                      <Loader2 size={13} className="animate-spin shrink-0" />
                      <span>กำลังลบ...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 size={13} className="shrink-0" />
                      <span>ลบรูปโปรไฟล์</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          <p className="text-[11px] text-slate-400 m-0">
            รองรับ JPG, PNG, WebP ขนาดไม่เกิน 5MB
          </p>
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-2 ${
            statusMsg.type === "success"
              ? "bg-emerald-50 text-emerald-800 border border-emerald-200/80"
              : "bg-rose-50 text-rose-800 border border-rose-200/80"
          }`}
        >
          {statusMsg.type === "success" ? (
            <Check size={14} className="text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle size={14} className="text-rose-600 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}
    </div>
  );
}
