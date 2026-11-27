"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Bell,
  CheckCheck,
  BookOpen,
  ShieldCheck,
  FileEdit,
  Sparkles,
  X,
  ArrowRight,
  ChevronRight,
  Loader2,
} from "lucide-react";
import {
  normalizeCompanyCode,
  type Company,
  type NotificationRecord,
  type NotificationType,
  type View,
} from "../../lib/types";
import { useCompany } from "../../lib/company-context";

export interface NotificationMenuProps {
  navigate?: (v: View) => void;
}

const POLL_INTERVAL_MS = 18_000;
const VALID_VIEWS = new Set<View>([
  "dashboard",
  "catalog",
  "my",
  "certificates",
  "admin",
  "profile",
]);

function getAuthHeaders(): HeadersInit {
  const headers: Record<string, string> = {};
  if (typeof window !== "undefined") {
    const token = window.localStorage.getItem("aag_auth_token") || "";
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  return headers;
}

function formatRelativeThaiTime(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "เมื่อสักครู่";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ชั่วโมงที่แล้ว`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return "เมื่อวานนี้";
  if (diffDay < 7) return `${diffDay} วันที่แล้ว`;
  try {
    return new Date(ts).toLocaleDateString("th-TH", {
      day: "numeric",
      month: "short",
    });
  } catch {
    return "";
  }
}

function renderNotificationIcon(type: NotificationType) {
  switch (type) {
    case "permission":
      return {
        boxClass: "bg-amber-500/10 text-amber-600 ring-amber-500/20",
        icon: <ShieldCheck size={16} className="stroke-[2.2]" />,
      };
    case "course":
      return {
        boxClass: "bg-emerald-500/10 text-emerald-600 ring-emerald-500/20",
        icon: <BookOpen size={16} className="stroke-[2.2]" />,
      };
    case "content":
      return {
        boxClass: "bg-sky-500/10 text-sky-600 ring-sky-500/20",
        icon: <FileEdit size={16} className="stroke-[2.2]" />,
      };
    default:
      return {
        boxClass: "bg-slate-500/10 text-slate-600 ring-slate-500/20",
        icon: <Sparkles size={16} className="stroke-[2.2]" />,
      };
  }
}

export default function NotificationMenu({ navigate }: NotificationMenuProps) {
  const router = useRouter();
  const { activeCompany, setActiveCompany } = useCompany();
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  const fetchNotifications = useCallback(async (showSpinner = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (showSpinner && mountedRef.current) {
      setLoading(true);
    }

    try {
      const res = await fetch("/api/notifications", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: getAuthHeaders(),
      });

      if (!mountedRef.current) return;

      if (res.status === 401 || res.status === 403) {
        setNotifications([]);
        setUnreadCount(0);
        return;
      }

      if (!res.ok) return;

      const data = await res.json().catch(() => null);
      if (!mountedRef.current || !data?.ok) return;

      const list: NotificationRecord[] = Array.isArray(data.notifications)
        ? data.notifications
        : [];
      const count =
        typeof data.unreadCount === "number"
          ? Math.max(0, data.unreadCount)
          : list.filter((n) => !n.isRead).length;

      setNotifications(list);
      setUnreadCount(count);
    } catch {
      // เครือข่ายสะดุดชั่วคราว — คงข้อมูลล่าสุดไว้โดยไม่ทำให้ UI พัง
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  // โหลดครั้งแรก + Smart Polling ทุก 18 วินาทีเฉพาะตอนแท็บเบราว์เซอร์เปิดอยู่
  useEffect(() => {
    mountedRef.current = true;
    void fetchNotifications(true);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchNotifications(false);
      }
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void fetchNotifications(false);
      }
    };

    const handleWindowFocus = () => {
      void fetchNotifications(false);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      mountedRef.current = false;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [fetchNotifications]);

  // ปิด Dropdown เมื่อคลิกนอกกล่องหรือกดปุ่ม Escape
  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleToggleBell = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        void fetchNotifications(false);
      }
      return next;
    });
  };

  // ปุ่ม "อ่านทั้งหมด": อัปเดตสถานะบนหน้าจอทันที + บันทึกลง MongoDB ผ่าน PATCH /api/notifications
  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0 || markingAll) return;

    setMarkingAll(true);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);

    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ markAll: true }),
      });
      const data = await res.json().catch(() => null);
      if (mountedRef.current && data?.ok && typeof data.unreadCount === "number") {
        setUnreadCount(Math.max(0, data.unreadCount));
      }
    } catch {
      // โหลดซ้ำในรอบ polling ถัดไป
    } finally {
      if (mountedRef.current) {
        setMarkingAll(false);
      }
    }
  };

  // เมื่อคลิกที่รายการแจ้งเตือน: ทำเครื่องหมายว่าอ่านแล้ว + นำทางไปยัง link เป้าหมาย
  const handleItemClick = (item: NotificationRecord) => {
    const wasUnread = !item.isRead;

    if (wasUnread) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));

      void fetch("/api/notifications", {
        method: "PATCH",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ notificationId: item.id }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (
            mountedRef.current &&
            data?.ok &&
            typeof data.unreadCount === "number"
          ) {
            setUnreadCount(Math.max(0, data.unreadCount));
          }
        })
        .catch(() => {});
    }

    setIsOpen(false);

    const targetLink = String(item.link || "/").trim() || "/";
    if (typeof window === "undefined") {
      router.push(targetLink);
      return;
    }

    try {
      const parsed = new URL(targetLink, window.location.origin);
      const pathCourseMatch = parsed.pathname.match(/^\/courses\/([^/?#]+)/);
      const courseParam =
        parsed.searchParams.get("courseId") ||
        parsed.searchParams.get("course") ||
        (pathCourseMatch ? decodeURIComponent(pathCourseMatch[1]) : null);
      const lessonParam =
        parsed.searchParams.get("lessonId") ||
        parsed.searchParams.get("lesson");
      const companyParam = normalizeCompanyCode(
        parsed.searchParams.get("company"),
      );
      const rawViewParam = parsed.searchParams.get("view");
      const viewParam: View | null =
        rawViewParam === "classroom"
          ? "catalog"
          : (rawViewParam as View | null);

      // สลับ activeCompany ให้ตรงกับบริษัทของคอร์สนั้นโดยอัตโนมัติ เพื่อไม่ให้ขึ้นว่าไม่พบคอร์ส
      if (companyParam && companyParam !== normalizeCompanyCode(activeCompany)) {
        setActiveCompany(companyParam as Company);
      }

      const isHomePath =
        parsed.pathname === "/" ||
        parsed.pathname === "" ||
        Boolean(pathCourseMatch);
      const isAcademyMountedPath =
        window.location.pathname === "/" ||
        window.location.pathname === "/admin" ||
        window.location.pathname === "/admin/courses" ||
        window.location.pathname.startsWith("/courses/");

      if (isHomePath && isAcademyMountedPath) {
        if (courseParam || companyParam) {
          window.dispatchEvent(
            new CustomEvent("aag:open-course", {
              detail: {
                courseId: courseParam || undefined,
                lessonId: lessonParam || undefined,
                company: companyParam || undefined,
                view:
                  viewParam && VALID_VIEWS.has(viewParam)
                    ? viewParam
                    : "catalog",
                forceRefresh: true,
              },
            }),
          );
          if (window.location.pathname !== "/") {
            router.push(
              `/${parsed.search || (courseParam ? `?view=classroom&courseId=${encodeURIComponent(courseParam)}` : "")}`,
            );
          }
          return;
        }
        if (navigate && window.location.pathname === "/") {
          const nextView: View =
            viewParam && VALID_VIEWS.has(viewParam) ? viewParam : "dashboard";
          navigate(nextView);
          return;
        }
      }

      router.push(parsed.pathname + parsed.search + parsed.hash);
    } catch {
      router.push(targetLink);
    }
  };

  const filteredNotifications =
    filter === "unread"
      ? notifications.filter((n) => !n.isRead)
      : notifications;

  const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <div className="relative inline-block" ref={dropdownRef}>
      {/* 1. ปุ่มกระดิ่ง (Bell Button) พร้อม Badge สีแดงแสดงจำนวนที่ยังไม่อ่านจริง */}
      <button
        type="button"
        onClick={handleToggleBell}
        className={`flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl ring-1 ring-inset bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 shadow-xs transition-all relative cursor-pointer ${
          isOpen
            ? "ring-emerald-600 text-emerald-700 bg-emerald-50/50"
            : "ring-slate-200"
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

        {unreadCount > 0 && (
          <span
            data-testid="notification-unread-badge"
            className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full text-[10px] min-w-[17px] h-[17px] px-1 flex items-center justify-center font-bold shadow-xs ring-2 ring-white"
          >
            {badgeText}
          </span>
        )}
      </button>

      {/* 2. Mobile Backdrop และกล่อง Dropdown แจ้งเตือน */}
      {isOpen && (
        <>
          {typeof document !== "undefined" ? (
            createPortal(
              <div
                onClick={() => setIsOpen(false)}
                className="fixed inset-0 bg-black/20 backdrop-blur-[2px] z-40 sm:hidden animate-in fade-in duration-150"
                aria-hidden="true"
              />,
              document.body,
            )
          ) : (
            <div
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-black/20 backdrop-blur-[2px] z-40 sm:hidden"
              aria-hidden="true"
            />
          )}

          {/* ตัวกล่องหลัก (Elevated Premium Container) */}
          <div
            className="fixed left-1/2 -translate-x-1/2 top-16 w-[92vw] max-w-[360px] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:translate-x-0 sm:w-[395px] sm:mt-2 z-50 bg-white rounded-2xl shadow-[0_20px_50px_rgba(15,23,42,0.12),0_4px_12px_rgba(0,0,0,0.05)] border border-slate-100 ring-1 ring-slate-900/5 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            role="menu"
          >
            {/* 1. ส่วนหัวแถวบน */}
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
                    disabled={markingAll}
                    className="text-[11.5px] font-semibold text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 px-2 py-1 rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60"
                    title="ทำเครื่องหมายว่าอ่านแล้วทั้งหมด"
                  >
                    <CheckCheck size={13} />
                    <span>อ่านทั้งหมด</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="ปิดการแจ้งเตือน"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* 2. แถบตัวกรอง: ทั้งหมด / ยังไม่อ่าน */}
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

            {/* 3. รายการแจ้งเตือนจริงจากฐานข้อมูล */}
            <div className="p-2.5 space-y-2 max-h-[380px] overflow-y-auto bg-slate-50/50 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200 [&::-webkit-scrollbar-track]:bg-transparent">
              {loading && notifications.length === 0 ? (
                <div className="py-10 px-4 text-center flex flex-col items-center justify-center gap-2 bg-white rounded-xl border border-slate-100">
                  <Loader2 size={20} className="animate-spin text-emerald-600" />
                  <p className="text-xs font-medium text-slate-500">
                    กำลังโหลดการแจ้งเตือน...
                  </p>
                </div>
              ) : filteredNotifications.length === 0 ? (
                <div className="py-9 px-4 text-center flex flex-col items-center justify-center gap-2 bg-white rounded-xl border border-dashed border-slate-200">
                  <div className="w-10 h-10 rounded-2xl bg-slate-50 ring-1 ring-inset ring-slate-200/70 flex items-center justify-center text-slate-300">
                    <Bell size={18} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-600">
                      {filter === "unread"
                        ? "ไม่มีการแจ้งเตือนที่ยังไม่อ่าน"
                        : "ยังไม่มีการแจ้งเตือนในขณะนี้"}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {filter === "unread"
                        ? "คุณเปิดอ่านการแจ้งเตือนทั้งหมดเรียบร้อยแล้ว"
                        : "ระบบจะแจ้งเตือนเมื่อมีการอัปเดตสิทธิ์หรือคอร์สเรียนใหม่"}
                    </p>
                  </div>
                </div>
              ) : (
                filteredNotifications.map((item) => {
                  const isUnread = !item.isRead;
                  const iconStyle = renderNotificationIcon(item.type);
                  const isCourseDeepLink =
                    item.type === "course" ||
                    item.type === "content" ||
                    Boolean(
                      item.link &&
                        (item.link.includes("courseId=") ||
                          item.link.includes("course=") ||
                          item.link.startsWith("/courses/")),
                    );

                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleItemClick(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleItemClick(item);
                        }
                      }}
                      className={`group relative flex items-start gap-2.5 p-2.5 rounded-xl border transition-all duration-200 cursor-pointer hover:bg-emerald-50/50 text-left ${
                        isUnread
                          ? "bg-white border-emerald-200 shadow-2xs hover:shadow-xs hover:border-emerald-300 ring-1 ring-emerald-500/10"
                          : "bg-white/90 border-slate-200/70 hover:border-emerald-200 hover:shadow-2xs"
                      }`}
                    >
                      {/* ไอคอนตามประเภทเหตุการณ์ */}
                      <div className="relative shrink-0 mt-0.5">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ring-1 ring-inset group-hover:scale-105 transition-transform ${iconStyle.boxClass}`}
                        >
                          {iconStyle.icon}
                        </div>
                        {isUnread && (
                          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white shadow-2xs" />
                        )}
                      </div>

                      {/* ข้อความแจ้งเตือน */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h4
                            className={`text-[13px] transition-colors leading-snug truncate ${
                              isUnread
                                ? "font-bold text-slate-900 group-hover:text-emerald-700"
                                : "font-semibold text-slate-700 group-hover:text-emerald-700"
                            }`}
                          >
                            {item.title}
                          </h4>
                          <span className="text-[11px] font-medium text-slate-400 shrink-0 whitespace-nowrap">
                            {formatRelativeThaiTime(item.createdAt)}
                          </span>
                        </div>

                        <p className="mt-0.5 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                          {item.message}
                        </p>

                        {isCourseDeepLink && (
                          <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 group-hover:text-emerald-800">
                            <span>เข้าสู่เนื้อหาหลักสูตร</span>
                            <ArrowRight
                              size={11}
                              className="group-hover:translate-x-0.5 transition-transform"
                            />
                          </span>
                        )}
                      </div>

                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition-all self-center shrink-0" />
                    </div>
                  );
                })
              )}
            </div>

            {/* 4. ส่วนท้าย */}
            <div className="p-2 bg-white border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={() => {
                  if (filter === "unread") {
                    setFilter("all");
                  } else {
                    void fetchNotifications(false);
                    setIsOpen(false);
                  }
                }}
                className="w-full py-2 px-3 rounded-xl hover:bg-emerald-50/70 text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer group"
              >
                <span>
                  {filter === "unread"
                    ? "ดูการแจ้งเตือนทั้งหมด"
                    : "ปิดหน้าต่างการแจ้งเตือน"}
                </span>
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
