"use client";

import { useState } from "react";
import { TrendingUp, Target, Flame } from "lucide-react";

interface DayLearningData {
  day: string;
  shortDay: string;
  minutes: number;
  target: number;
}

const WEEKLY_DATA: DayLearningData[] = [
  { day: "วันจันทร์", shortDay: "จ.", minutes: 35, target: 30 },
  { day: "วันอังคาร", shortDay: "อ.", minutes: 55, target: 30 },
  { day: "วันพุธ", shortDay: "พ.", minutes: 20, target: 30 },
  { day: "วันพฤหัสบดี", shortDay: "พฤ.", minutes: 65, target: 30 },
  { day: "วันศุกร์", shortDay: "ศ.", minutes: 45, target: 30 },
  { day: "วันเสาร์", shortDay: "ส.", minutes: 80, target: 30 },
  { day: "วันอาทิตย์", shortDay: "อา.", minutes: 30, target: 30 },
];

export default function LearningStatsChart() {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const maxMinutes = Math.max(...WEEKLY_DATA.map((d) => d.minutes), 80);
  const totalWeekMinutes = WEEKLY_DATA.reduce((acc, cur) => acc + cur.minutes, 0);
  const avgMinutes = Math.round(totalWeekMinutes / WEEKLY_DATA.length);

  return (
    <div className="bg-white rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-slate-100 shadow-2xs space-y-2.5 sm:space-y-3">
      {/* Chart Header - Compact */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center flex-shrink-0">
            <TrendingUp size={15} />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-bold text-slate-800 truncate">เวลาเรียนรู้รายสัปดาห์</h4>
          </div>
        </div>

        {/* Quick Badges */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200/60">
            <Flame size={11} className="text-amber-500" />
            {avgMinutes} น./วัน
          </span>
          <span className="hidden xs:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-50 text-slate-600 border border-slate-200">
            รวม {totalWeekMinutes} นาที
          </span>
        </div>
      </div>

      {/* Bar Chart Container - Compact Height (h-28 on mobile, h-36 on tablet/desktop) */}
      <div className="pt-2 pb-0.5">
        <div className="h-28 sm:h-36 w-full flex items-end justify-between gap-1.5 sm:gap-3 relative px-1 sm:px-2">
          {/* Target Reference Line */}
          <div
            className="absolute left-0 right-0 border-b border-dashed border-emerald-300 pointer-events-none z-0"
            style={{ bottom: `${(30 / maxMinutes) * 100}%` }}
          >
            <span className="absolute -top-3.5 right-1 text-[9px] font-semibold text-emerald-700 bg-emerald-50/90 px-1 py-0.2 rounded flex items-center gap-0.5">
              <Target size={9} /> 30 น.
            </span>
          </div>

          {/* Bar Columns */}
          {WEEKLY_DATA.map((item, index) => {
            const heightPercent = Math.min(100, Math.round((item.minutes / maxMinutes) * 100));
            const isHovered = hoveredIdx === index;
            const reachedTarget = item.minutes >= item.target;

            return (
              <div
                key={item.day}
                className="flex-1 flex flex-col items-center h-full justify-end relative group cursor-pointer"
                onMouseEnter={() => setHoveredIdx(index)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                {/* Floating Tooltip */}
                <div
                  className={`absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 z-20 transition-all duration-150 pointer-events-none whitespace-nowrap ${isHovered
                      ? "opacity-100 scale-100 translate-y-0"
                      : "opacity-0 scale-95 translate-y-1 pointer-events-none"
                    }`}
                >
                  <div className="bg-slate-900 text-white text-[10px] rounded-md px-2 py-1 shadow-lg flex flex-col items-center leading-tight">
                    <span className="font-semibold">{item.day}</span>
                    <span className="text-emerald-300 font-bold">{item.minutes} นาที</span>
                  </div>
                  <div className="w-1.5 h-1.5 bg-slate-900 rotate-45 mx-auto -mt-0.5" />
                </div>

                {/* Animated Bar with Gradient */}
                <div className="w-full max-w-[26px] sm:max-w-[32px] bg-slate-100 rounded-t-md sm:rounded-t-lg relative overflow-hidden h-full flex items-end">
                  <div
                    className={`w-full rounded-t-md sm:rounded-t-lg transition-all duration-300 ease-out ${reachedTarget
                        ? "bg-gradient-to-t from-emerald-600 via-emerald-500 to-teal-400 shadow-2xs"
                        : "bg-gradient-to-t from-slate-400 to-slate-300"
                      } ${isHovered ? "brightness-110 ring-2 ring-emerald-500/40" : ""}`}
                    style={{ height: `${heightPercent}%` }}
                  />
                </div>

                {/* Day Label */}
                <span
                  className={`text-[10px] sm:text-xs mt-1 transition font-medium ${isHovered ? "text-emerald-800 font-bold" : "text-slate-500"
                    }`}
                >
                  {item.shortDay}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Progress Breakdown - Compact row */}
      <div className="pt-2 border-t border-slate-100 grid grid-cols-3 gap-2 text-[10px] sm:text-xs">
        <div>
          <div className="flex justify-between text-slate-500 mb-0.5">
            <span className="truncate">ชีวมวล</span>
            <span className="font-bold text-slate-800 ml-1">85%</span>
          </div>
          <div className="h-1 w-full bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-emerald-600 rounded-full w-[85%]" />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-slate-500 mb-0.5">
            <span className="truncate">การผลิต</span>
            <span className="font-bold text-slate-800 ml-1">65%</span>
          </div>
          <div className="h-1 w-full bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-teal-600 rounded-full w-[65%]" />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-slate-500 mb-0.5">
            <span className="truncate">ความยั่งยืน</span>
            <span className="font-bold text-slate-800 ml-1">40%</span>
          </div>
          <div className="h-1 w-full bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-amber-500 rounded-full w-[40%]" />
          </div>
        </div>
      </div>
    </div>
  );
}
