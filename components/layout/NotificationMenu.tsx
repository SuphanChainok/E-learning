"use client";

import { useState, useRef, useEffect } from "react";
import {
  Bell,
  CheckCheck,
  BookOpen,
  Award,
  Sparkles,
  Clock,
  ArrowRight,
  Inbox,
} from "lucide-react";

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  type: "course" | "quiz" | "system";
}

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "notif-1",
    title: "เพิ่มคอร์สเรียนใหม่แล้ว",
    message: "หลักสูตร 'ความปลอดภัยและชีวอนามัยในการทำงาน' พร้อมให้คุณเริ่มศึกษาแล้ว",
    time: "10 นาทีที่แล้ว",
    read: false,
    type: "course",
  },
  {
    id: "notif-2",
    title: "คุณผ่านการทดสอบหลักสูตร",
    message: "ยินดีด้วย! คุณทำคะแนนแบบทดสอบผ่าน 100% และได้รับใบประกาศนียบัตร",
    time: "2 ชั่วโมงที่แล้ว",
    read: false,
    type: "quiz",
  },
  {
    id: "notif-3",
    title: "ยินดีต้อนรับสู่ระบบ AGE Group Learning",
    message: "เริ่มต้นสำรวจคลังบทเรียนและสะสมชั่วโมงการเรียนรู้ตามสายงานของคุณได้ทันที",
    time: "เมื่อวานนี้",
    read: true,
    type: "system",
  },
];

export default function NotificationMenu() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // คำนวณจำนวนแจ้งเตือนที่ยังไม่ได้อ่าน (Unread Count)
  const unreadCount = notifications.filter((n) => !n.read).length;

  // จัดการ Click Outside เพื่อปิด Dropdown อัตโนมัติ
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // ทำเครื่องหมายอ่านแล้วทั้งหมด
  const handleMarkAllAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  // คลิกที่รายการแจ้งเตือนเพื่อเปลี่ยนสถานะเป็นอ่านแล้ว
  const handleItemClick = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  };

  return (
    <div className="relative inline-block" ref={dropdownRef}>
      {/* 1. ปุ่มกระดิ่ง (Bell Button) พร้อม Badge สีแดง */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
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
            isOpen ? "scale-105 text-emerald-700" : "text-slate-600 hover:text-slate-900"
          }`}
        />

        {/* Badge แจ้งเตือนสีแดง (แสดงเมื่อมีรายการยังไม่อ่าน) */}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full text-[10px] w-4 h-4 flex items-center justify-center font-bold shadow-xs animate-pulse">
            {unreadCount}
          </span>
        )}
      </button>

      {/* 2. กล่อง Dropdown แจ้งเตือน */}
      {isOpen && (
        <div
          className="fixed left-1/2 -translate-x-1/2 top-[70px] w-[95vw] max-w-[360px] sm:absolute sm:left-auto sm:right-0 sm:translate-x-0 sm:top-full sm:mt-2 sm:w-96 sm:max-w-none bg-white shadow-2xl border border-slate-100 rounded-2xl overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150"
          role="menu"
        >
          {/* ส่วนหัว (Header) */}
          <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-slate-800">
                การแจ้งเตือน (Notifications)
              </span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 bg-red-100 text-red-700 font-bold text-[10px] rounded-full">
                  ใหม่ {unreadCount}
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                className="flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer transition"
              >
                <CheckCheck size={13} />
                <span>อ่านแล้วทั้งหมด</span>
              </button>
            )}
          </div>

          {/* ส่วนเนื้อหารายการ (Notification List) */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <Inbox size={28} className="text-slate-300" />
                <span>ไม่มีการแจ้งเตือนใหม่ในขณะนี้</span>
              </div>
            ) : (
              notifications.map((item) => {
                const isUnread = !item.read;

                return (
                  <div
                    key={item.id}
                    onClick={() => handleItemClick(item.id)}
                    className={`p-3.5 flex items-start gap-3 transition-colors cursor-pointer text-left ${
                      isUnread
                        ? "bg-emerald-50/50 hover:bg-emerald-50/80"
                        : "bg-white hover:bg-slate-50"
                    }`}
                  >
                    {/* ไอคอนตามประเภทของการแจ้งเตือน */}
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${
                        item.type === "course"
                          ? "bg-emerald-100 text-emerald-700"
                          : item.type === "quiz"
                            ? "bg-amber-100 text-amber-700"
                            : "bg-sky-100 text-sky-700"
                      }`}
                    >
                      {item.type === "course" ? (
                        <BookOpen size={16} />
                      ) : item.type === "quiz" ? (
                        <Award size={16} />
                      ) : (
                        <Sparkles size={16} />
                      )}
                    </div>

                    {/* รายละเอียดข้อความ */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h4
                          className={`text-xs font-bold truncate ${
                            isUnread ? "text-slate-900" : "text-slate-700"
                          }`}
                        >
                          {item.title}
                        </h4>
                        {/* จุดกลมสีเขียวแสดงสถานะยังไม่อ่าน */}
                        {isUnread && (
                          <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5 leading-relaxed">
                        {item.message}
                      </p>
                      <div className="flex items-center gap-1 text-[10px] text-slate-400 mt-1.5 font-medium">
                        <Clock size={11} className="shrink-0" />
                        <span>{item.time}</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* ส่วนท้าย (Footer) */}
          <div className="p-2 bg-slate-50/90 border-t border-slate-100 text-center">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-full py-1.5 text-xs font-bold text-slate-600 hover:text-emerald-800 rounded-lg hover:bg-slate-100 transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>ดูการแจ้งเตือนทั้งหมด</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
