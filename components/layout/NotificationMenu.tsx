"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Bell,
  CheckCheck,
  BookOpen,
  Award,
  Sparkles,
  X,
  ArrowRight,
  ChevronRight,
} from "lucide-react";
import type { View } from "../../lib/types";

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  isRead: boolean;
  type: "course" | "quiz" | "system";
  href?: string;
  targetView?: View;
}

export interface NotificationMenuProps {
  navigate?: (v: View) => void;
}

const STORAGE_KEY = "read_notification_ids";

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "notif-1",
    title: "เพิ่มคอร์สเรียนใหม่แล้ว",
    message:
      "หลักสูตร 'ความปลอดภัยและชีวอนามัยในการทำงาน' พร้อมให้คุณเริ่มศึกษาแล้ว",
    time: "10 นาทีที่แล้ว",
    isRead: false,
    type: "course",
    targetView: "catalog",
  },
  {
    id: "notif-2",
    title: "คุณผ่านการทดสอบหลักสูตร",
    message:
      "ยินดีด้วย! คุณทำคะแนนแบบทดสอบผ่าน 100% และได้รับใบประกาศนียบัตร",
    time: "2 ชั่วโมงที่แล้ว",
    isRead: false,
    type: "quiz",
    targetView: "certificates",
  },
  {
    id: "notif-3",
    title: "ยินดีต้อนรับสู่ระบบ AGE Group Learning",
    message:
      "เริ่มต้นสำรวจคลังบทเรียนและสะสมชั่วโมงการเรียนรู้ตามสายงานของคุณได้ทันที",
    time: "เมื่อวานนี้",
    isRead: true,
    type: "system",
    targetView: "dashboard",
  },
];

function getStoredReadIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function saveStoredReadIds(newIds: string[]): string[] {
  if (typeof window === "undefined") return newIds;
  try {
    const existing = getStoredReadIds();
    const merged = Array.from(new Set([...existing, ...newIds]));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return newIds;
  }
}

async function syncReadIdsWithApi(ids: string[]) {
  if (!ids.length || typeof window === "undefined") return;
  try {
    const token = window.localStorage.getItem("aag_auth_token") || "";
    await fetch("/api/notifications/read", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ ids }),
    });
  } catch {
    // Fallback to localStorage seamlessly if offline
  }
}

export default function NotificationMenu({ navigate }: NotificationMenuProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [notifications, setNotifications] = useState<NotificationItem[]>(
    INITIAL_NOTIFICATIONS,
  );
  // สถานะว่าผู้ใช้กดเปิดกระดิ่งดูแล้ว (Seen) เพื่อเคลียร์ Badge สีแดงบนกระดิ่งทันที
  const [hasSeenBell, setHasSeenBell] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // โหลดสถานะการอ่านจาก localStorage และซิงก์กับ Backend API เมื่อโหลดหน้าเว็บ
  useEffect(() => {
    const localReadIds = getStoredReadIds();
    if (localReadIds.length > 0) {
      setNotifications((prev) =>
        prev.map((item) =>
          localReadIds.includes(item.id) ? { ...item, isRead: true } : item,
        ),
      );
    }
    setIsHydrated(true);

    // ดึงข้อมูลรายการที่อ่านแล้วจาก API หลังบ้าน (ถ้ามี Session)
    const token =
      typeof window !== "undefined"
        ? window.localStorage.getItem("aag_auth_token") || ""
        : "";
    fetch("/api/notifications/read", {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.ok && Array.isArray(data.readIds) && data.readIds.length > 0) {
          const merged = saveStoredReadIds(data.readIds.map(String));
          setNotifications((prev) =>
            prev.map((item) =>
              merged.includes(item.id) ? { ...item, isRead: true } : item,
            ),
          );
        }
      })
      .catch(() => {});
  }, []);

  // คำนวณจำนวนแจ้งเตือนที่ยังไม่ได้อ่าน (Unread Count)
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  // ตัวเลข Badge สีแดงบนปุ่มกระดิ่ง: เคลียร์ทันทีเมื่อกดเปิดกระดิ่ง (Seen) หรือเมื่ออ่านครบแล้ว
  const bellBadgeCount = !isHydrated || hasSeenBell ? 0 : unreadCount;

  // รายการแจ้งเตือนที่ผ่านตัวกรอง (ทั้งหมด / ยังไม่อ่าน)
  const filteredNotifications =
    filter === "unread"
      ? notifications.filter((n) => !n.isRead)
      : notifications;

  // ปิดเมนูและซิงก์รายการที่เปิดเห็นแล้วให้เป็นอ่านแล้วในหน่วยความจำ
  const closeMenuAndSyncSeen = useCallback(() => {
    setIsOpen(false);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }, []);

  // บันทึกสถานะรายการที่อ่านแล้วทั้งหมดลง State + localStorage + API
  const persistAllAsRead = useCallback(() => {
    setNotifications((prev) => {
      const allIds = prev.map((n) => n.id);
      saveStoredReadIds(allIds);
      void syncReadIdsWithApi(allIds);
      return prev.map((n) => ({ ...n, isRead: true }));
    });
    setHasSeenBell(true);
  }, []);

  // จัดการ Click Outside เพื่อปิด Dropdown อัตโนมัติ
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        if (isOpen) {
          closeMenuAndSyncSeen();
        }
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen, closeMenuAndSyncSeen]);

  // เมื่อกดปุ่มกระดิ่ง (Seen): เปิด/ปิดเมนู และเคลียร์ตัวเลข Badge สีแดงทันทีพร้อมจำสถานะลง localStorage/API
  const handleToggleBell = () => {
    if (!isOpen) {
      setIsOpen(true);
      setHasSeenBell(true);
      const currentIds = notifications.map((n) => n.id);
      saveStoredReadIds(currentIds);
      void syncReadIdsWithApi(currentIds);
    } else {
      closeMenuAndSyncSeen();
    }
  };

  // ปุ่ม "อ่านทั้งหมด": เปลี่ยนทุกรายการเป็น isRead: true ทันที
  const handleMarkAllAsRead = () => {
    persistAllAsRead();
  };

  // เมื่อคลิกที่รายการแจ้งเตือน: อัปเดต isRead: true ทันที บันทึกลง localStorage/API และนำทางไปยังลิงก์ (ถ้ามี)
  const handleItemClick = (item: NotificationItem) => {
    saveStoredReadIds([item.id]);
    void syncReadIdsWithApi([item.id]);

    setNotifications((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
    );

    if (item.targetView && navigate) {
      navigate(item.targetView);
      setIsOpen(false);
    } else if (item.href) {
      router.push(item.href);
      setIsOpen(false);
    }
  };

  return (
    <div className="relative inline-block" ref={dropdownRef}>
      {/* 1. ปุ่มกระดิ่ง (Bell Button) พร้อม Badge สีแดง */}
      <button
        type="button"
        onClick={handleToggleBell}
        className={`flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 shadow-sm transition-all relative cursor-pointer ${
          isOpen
            ? "border-emerald-600 ring-2 ring-emerald-500/20 text-emerald-700 bg-emerald-50/50"
            : ""
        }`}
        title="การแจ้งเตือน (Notifications)"
        aria-label="การแจ้งเตือน"
        aria-expanded={isOpen}
      >
        <Bell
          size={19}
          className={`transition-transform duration-200 ${
            isOpen
              ? "scale-105 text-emerald-700"
              : "text-slate-600 hover:text-slate-900"
          }`}
        />

        {/* Badge แจ้งเตือนสีแดง (ซ่อนทันทีที่เปิดดูหรืออ่านครบแล้ว) */}
        {bellBadgeCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full text-[10px] min-w-[16px] h-4 px-1 flex items-center justify-center font-bold shadow-xs animate-pulse">
            {bellBadgeCount}
          </span>
        )}
      </button>

      {/* 2. ฉากหลังเบลอสีดำจางๆ บนมือถือ (Mobile Backdrop) และกล่อง Dropdown แจ้งเตือน */}
      {isOpen && (
        <>
          {/* Mobile Backdrop: ใช้ Portal ไปที่ document.body เพื่อไม่ให้ติดขอบ backdrop-blur ของ Navbar */}
          {typeof document !== "undefined" ? (
            createPortal(
              <div
                onClick={closeMenuAndSyncSeen}
                className="fixed inset-0 bg-black/20 backdrop-blur-[2px] z-40 sm:hidden animate-in fade-in duration-150"
                aria-hidden="true"
              />,
              document.body,
            )
          ) : (
            <div
              onClick={closeMenuAndSyncSeen}
              className="fixed inset-0 bg-black/20 backdrop-blur-[2px] z-40 sm:hidden"
              aria-hidden="true"
            />
          )}

          {/* ตัวกล่องหลัก (Elevated Premium Container) */}
          <div
            className="fixed left-1/2 -translate-x-1/2 top-16 w-[92vw] max-w-[360px] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:translate-x-0 sm:w-[390px] sm:mt-2 z-50 bg-white rounded-2xl shadow-[0_20px_50px_rgba(15,23,42,0.12),0_4px_12px_rgba(0,0,0,0.05)] border border-slate-100 ring-1 ring-slate-900/5 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            role="menu"
          >
            {/* 1. ส่วนหัวแถวบน (Executive Header) */}
            <div className="px-4 py-3 bg-white border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 ring-1 ring-emerald-500/20 flex items-center justify-center">
                  <Bell size={14} className="stroke-[2.2]" />
                </div>
                <span className="text-[14px] font-bold text-slate-900 tracking-tight">
                  การแจ้งเตือน
                </span>
                {unreadCount > 0 ? (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white shadow-2xs">
                    {unreadCount} ใหม่
                  </span>
                ) : (
                  <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                    อ่านครบแล้ว
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllAsRead}
                    className="text-[11.5px] font-semibold text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 px-2 py-1 rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer"
                    title="ทำเครื่องหมายว่าอ่านแล้วทั้งหมด"
                  >
                    <CheckCheck size={13} />
                    <span>อ่านทั้งหมด</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={closeMenuAndSyncSeen}
                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="ปิดการแจ้งเตือน"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* 2. แถบตัวกรองแบบ Segmented Pill Switch (ทันสมัย สมมาตร ไม่เกะกะ) */}
            <div className="px-3.5 py-2 bg-white border-b border-slate-100/80">
              <div className="flex p-0.5 bg-slate-100/90 rounded-xl text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setFilter("all")}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    filter === "all"
                      ? "bg-white text-emerald-800 shadow-xs"
                      : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/50"
                  }`}
                >
                  <span>ทั้งหมด</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                      filter === "all"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-200/70 text-slate-600"
                    }`}
                  >
                    {notifications.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setFilter("unread")}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    filter === "unread"
                      ? "bg-white text-emerald-800 shadow-xs"
                      : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/50"
                  }`}
                >
                  <span>ยังไม่อ่าน</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                      filter === "unread"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-200/70 text-slate-600"
                    }`}
                  >
                    {unreadCount}
                  </span>
                </button>
              </div>
            </div>

            {/* 3. รายการแจ้งเตือน (Card-in-List Mini-Cards: พอดี 3-4 การ์ด ไม่โดนตัดขอบล่าง) */}
            <div className="p-2.5 space-y-2 max-h-[380px] overflow-y-auto bg-slate-50/50 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200 [&::-webkit-scrollbar-track]:bg-transparent">
              {filteredNotifications.length === 0 ? (
                <div className="py-9 px-4 text-center flex flex-col items-center justify-center gap-2 bg-white rounded-xl border border-dashed border-slate-200">
                  <div className="w-10 h-10 rounded-2xl bg-slate-50 ring-1 ring-inset ring-slate-200/70 flex items-center justify-center text-slate-300">
                    <Bell size={18} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-600">
                      {filter === "unread"
                        ? "ไม่มีการแจ้งเตือนที่ยังไม่อ่าน"
                        : "ไม่มีการแจ้งเตือนใหม่ในขณะนี้"}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {filter === "unread"
                        ? "คุณเปิดอ่านการแจ้งเตือนทั้งหมดแล้ว"
                        : "ระบบจะแจ้งเตือนเมื่อมีบทเรียนหรือกิจกรรมใหม่"}
                    </p>
                  </div>
                </div>
              ) : (
                filteredNotifications.map((item) => {
                  const isUnread = !item.isRead;

                  return (
                    <div
                      key={item.id}
                      onClick={() => handleItemClick(item)}
                      className={`group relative flex items-start gap-2.5 p-2.5 rounded-xl border transition-all duration-200 cursor-pointer text-left ${
                        isUnread
                          ? "bg-white border-emerald-200 shadow-2xs hover:shadow-xs hover:border-emerald-300 ring-1 ring-emerald-500/10"
                          : "bg-white border-slate-200/70 hover:border-emerald-200 hover:shadow-2xs"
                      }`}
                    >
                      {/* ไอคอนด้านซ้าย (Squircle with Glow) */}
                      <div className="relative shrink-0 mt-0.5">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ring-1 ring-inset group-hover:scale-105 transition-transform ${
                            item.type === "course"
                              ? "bg-emerald-500/10 text-emerald-600 ring-emerald-500/20"
                              : item.type === "quiz"
                                ? "bg-amber-500/10 text-amber-600 ring-amber-500/20"
                                : "bg-sky-500/10 text-sky-600 ring-sky-500/20"
                          }`}
                        >
                          {item.type === "course" ? (
                            <BookOpen size={16} className="stroke-[2.2]" />
                          ) : item.type === "quiz" ? (
                            <Award size={16} className="stroke-[2.2]" />
                          ) : (
                            <Sparkles size={16} className="stroke-[2.2]" />
                          )}
                        </div>
                        {isUnread && (
                          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white shadow-2xs" />
                        )}
                      </div>

                      {/* กล่องข้อความฝั่งขวา */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-[13px] font-bold text-slate-800 group-hover:text-emerald-700 transition-colors leading-snug truncate">
                            {item.title}
                          </h4>
                          <span className="text-[11px] font-medium text-slate-400 shrink-0 whitespace-nowrap">
                            {item.time}
                          </span>
                        </div>

                        <p className="mt-0.5 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                          {item.message}
                        </p>
                      </div>

                      {/* ลูกศรด้านขวาเมื่อ Hover */}
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-600 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all self-center shrink-0" />
                    </div>
                  );
                })
              )}
            </div>

            {/* 4. ส่วนท้าย (Refined Bottom Bar) */}
            <div className="p-2 bg-white border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={() => {
                  if (filter === "unread") {
                    setFilter("all");
                  } else {
                    closeMenuAndSyncSeen();
                  }
                }}
                className="w-full py-2 px-3 rounded-xl hover:bg-emerald-50/70 text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer group"
              >
                <span>ดูการแจ้งเตือนทั้งหมด</span>
                <ArrowRight
                  size={13}
                  className="text-emerald-600 group-hover:translate-x-0.5 transition-transform"
                />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
