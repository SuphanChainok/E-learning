import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET } from "../app/api/reports/learners/route.ts";
import {
  buildEmployeeSummaryExcelRows,
  buildLearnerReports,
  buildRawCourseExcelRows,
  formatSortableDateTime,
} from "../lib/learner-reports.ts";
import { signSession } from "../lib/security.ts";
import { memory } from "../lib/store.ts";
import { canViewLearnerReports, normalizeRole } from "../lib/types.ts";

test("role access allows instructor, manager, admin, and super_admin to view learner reports", () => {
  assert.equal(canViewLearnerReports("instructor"), true);
  assert.equal(canViewLearnerReports("manager"), true);
  assert.equal(canViewLearnerReports("admin"), true);
  assert.equal(canViewLearnerReports("super_admin"), true);
  assert.equal(canViewLearnerReports("employee"), false);
  assert.equal(canViewLearnerReports("learner"), false);
  assert.equal(normalizeRole("instructor"), "manager");
  assert.equal(normalizeRole("super_admin"), "admin");
});

test("buildLearnerReports enforces 100% strict company isolation, groups by employee, and outputs clean 2-sheet Excel data", () => {
  const dataset = {
    users: [
      {
        id: "u-emp-1",
        empId: "001001",
        name: "สมชาย ใจดี",
        email: "somchai@age.co.th",
        role: "employee" as const,
        company: "AGE",
        department: "ฝ่ายปฏิบัติการ",
      },
      {
        id: "u-emp-2",
        empId: "001002",
        name: "สมหญิง รักเรียน",
        email: "somying@age.co.th",
        role: "employee" as const,
        company: "AGE",
        department: "ฝ่ายบุคคล",
      },
      {
        id: "u-emp-3",
        empId: "002001",
        name: "วิชัย ก้าวหน้า",
        email: "wichai@abm.co.th",
        role: "employee" as const,
        company: "ABM",
      },
    ],
    courses: [
      {
        id: "c-age-1",
        title: "มาตรฐานความปลอดภัยคลังสินค้า",
        subtitle: "Safety",
        category: "ความปลอดภัย",
        company: "AGE",
        companyCode: "AGE",
        description: "desc",
        instructor: "SHE Team",
        duration: 5,
        color: "mint" as const,
        icon: "shield" as const,
        level: "พื้นฐาน",
        lessons: [
          {
            id: "l-pdf-1",
            title: "คู่มือ PDF",
            content: "อ่านคู่มือ",
            minutes: 5,
            type: "pdf" as const,
            pdfUrl: "/pdfs/safety.pdf",
          },
        ],
        quiz: { question: "Q1?", options: ["A", "B"], answer: 0 },
      },
      {
        id: "c-age-2",
        title: "จริยธรรมองค์กร AGE",
        subtitle: "Ethics",
        category: "องค์กรและวัฒนธรรม",
        company: "AGE",
        companyCode: "AGE",
        description: "desc",
        instructor: "HR Team",
        duration: 5,
        color: "blue" as const,
        icon: "people" as const,
        level: "พื้นฐาน",
        lessons: [
          {
            id: "l-pdf-2",
            title: "คู่มือจริยธรรม",
            content: "อ่านคู่มือ",
            minutes: 5,
            type: "pdf" as const,
            pdfUrl: "/pdfs/ethics.pdf",
          },
        ],
        quiz: { question: "Q1?", options: ["A", "B"], answer: 0 },
        quizzes: [
          { question: "Q1?", options: ["A", "B"], answer: 0 },
          { question: "Q2?", options: ["A", "B"], answer: 1 },
        ],
      },
      {
        id: "c-abm-1",
        title: "หลักสูตร ABM เฉพาะกิจ",
        subtitle: "ABM",
        category: "ทั่วไป",
        company: "ABM",
        companyCode: "ABM",
        description: "desc",
        instructor: "ABM Team",
        duration: 5,
        color: "blue" as const,
        icon: "spark" as const,
        level: "พื้นฐาน",
        lessons: [
          {
            id: "l-abm-1",
            title: "บทที่ 1",
            content: "เนื้อหา",
            minutes: 5,
            type: "pdf" as const,
            pdfUrl: "/pdfs/abm.pdf",
          },
        ],
        quiz: { question: "Q1?", options: ["A", "B"], answer: 0 },
      },
    ],
    progress: [
      {
        userId: "u-emp-1",
        courseId: "c-age-1",
        completed: ["l-pdf-1"],
        passed: true,
        quizScore: 4,
        quizTotal: 5,
        completedAt: "2026-11-20T09:00:00.000Z",
        updatedAt: "2026-11-20T09:00:00.000Z",
      },
      {
        userId: "u-emp-1",
        courseId: "c-age-2",
        completed: ["l-pdf-2"],
        passed: true,
        quizScore: 2,
        quizTotal: 2,
        completedAt: "2026-11-20T09:30:00.000Z",
        updatedAt: "2026-11-20T09:30:00.000Z",
      },
      {
        // Even if an ABM employee accidentally had progress in an AGE course, strict company isolation must exclude them from AGE
        userId: "u-emp-3",
        courseId: "c-age-1",
        completed: ["l-pdf-1"],
        passed: true,
        quizScore: 5,
        quizTotal: 5,
        updatedAt: "2026-11-20T07:00:00.000Z",
      },
      {
        userId: "u-emp-3",
        courseId: "c-abm-1",
        completed: [],
        passed: false,
        updatedAt: "2026-11-20T07:00:00.000Z",
      },
    ],
    videoProgress: [],
    pdfProgress: [
      {
        userId: "u-emp-1",
        courseId: "c-age-1",
        lessonId: "l-pdf-1",
        completedPages: [1, 2],
        lastPage: 2,
        totalPages: 2,
        progressPercent: 100,
        completed: true,
        updatedAt: "2026-11-20T08:55:00.000Z",
        revision: 2,
      },
      {
        userId: "u-emp-1",
        courseId: "c-age-2",
        lessonId: "l-pdf-2",
        completedPages: [1],
        lastPage: 1,
        totalPages: 1,
        progressPercent: 100,
        completed: true,
        updatedAt: "2026-11-20T09:25:00.000Z",
        revision: 1,
      },
    ],
  };

  // Strict AGE isolation: must include ONLY AGE courses & AGE employees (u-emp-1, u-emp-2), NEVER u-emp-3 (ABM)
  const ageReport = buildLearnerReports(dataset, { company: "AGE" });
  assert.equal(ageReport.company, "AGE");
  assert.equal(ageReport.courses.length, 2);
  assert.equal(ageReport.employees.length, 2);
  assert.equal(
    ageReport.employees.some((e) => e.userId === "u-emp-3"),
    false,
    "ABM user must never appear in AGE report",
  );
  assert.equal(ageReport.summary.uniqueLearners, 2);

  // Employee 1 completed & passed 2/2 -> "ครบทั้งหมด"
  const emp1 = ageReport.employees.find((e) => e.userId === "u-emp-1");
  assert.ok(emp1);
  assert.equal(emp1.totalCourses, 2);
  assert.equal(emp1.completedCourses, 2);
  assert.equal(emp1.passedCourses, 2);
  assert.equal(emp1.averageProgress, 100);
  assert.equal(emp1.overallStatus, "ครบทั้งหมด");

  // Employee 2 has 0 progress on 2 AGE courses -> "ยังไม่เริ่ม"
  const emp2 = ageReport.employees.find((e) => e.userId === "u-emp-2");
  assert.ok(emp2);
  assert.equal(emp2.totalCourses, 2);
  assert.equal(emp2.completedCourses, 0);
  assert.equal(emp2.passedCourses, 0);
  assert.equal(emp2.averageProgress, 0);
  assert.equal(emp2.overallStatus, "ยังไม่เริ่ม");

  // Sheet 1: สรุปรายบุคคล (1 person = 1 row)
  const sheet1 = buildEmployeeSummaryExcelRows(ageReport.employees);
  assert.equal(sheet1.length, 2);
  const emp1Sheet = sheet1.find((r) => r["ID EMP"] === "001001");
  assert.ok(emp1Sheet);
  assert.equal(emp1Sheet["รหัสบริษัท"], "AGE");
  assert.equal(emp1Sheet["จำนวนคอร์สทั้งหมด"], 2);
  assert.equal(emp1Sheet["เรียนจบแล้ว (คอร์ส)"], 2);
  assert.equal(emp1Sheet["สอบผ่านแล้ว (คอร์ส)"], 2);
  assert.equal(emp1Sheet["ความคืบหน้าเฉลี่ย (%)"], 100);
  assert.equal(typeof emp1Sheet["ความคืบหน้าเฉลี่ย (%)"], "number");

  // Sheet 2: ข้อมูลดิบ_รายคอร์ส (strictly separated numeric columns + YYYY-MM-DD HH:mm)
  const sheet2 = buildRawCourseExcelRows(ageReport.rows);
  assert.equal(sheet2.length, 4);
  const safetyRow = sheet2.find(
    (r) => r["ID EMP"] === "001001" && r["ชื่อหลักสูตร"] === "มาตรฐานความปลอดภัยคลังสินค้า",
  );
  assert.ok(safetyRow);
  assert.equal(safetyRow["รหัสบริษัท"], "AGE");
  assert.equal(safetyRow["ID EMP"], "001001");
  assert.equal(safetyRow["หมวดหมู่"], "ความปลอดภัย");
  assert.equal(safetyRow["ความคืบหน้า (%)"], 100);
  assert.equal(typeof safetyRow["ความคืบหน้า (%)"], "number");
  assert.equal(safetyRow["คะแนนที่ได้"], 4);
  assert.equal(typeof safetyRow["คะแนนที่ได้"], "number");
  assert.equal(safetyRow["คะแนนเต็ม"], 5);
  assert.equal(typeof safetyRow["คะแนนเต็ม"], "number");
  assert.equal(safetyRow["เปอร์เซ็นต์คะแนนสอบ (%)"], 80);
  assert.equal(typeof safetyRow["เปอร์เซ็นต์คะแนนสอบ (%)"], "number");
  assert.equal(safetyRow["สถานะการสอบ"], "ผ่าน");
  assert.match(
    safetyRow["วันที่อัปเดตล่าสุด"],
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/,
  );

  // formatSortableDateTime returns empty string for null/invalid
  assert.equal(formatSortableDateTime(null), "");
});

test("GET /api/reports/learners enforces company requirement, RBAC, and cross-company isolation", async () => {
  const store = memory();
  const prevUsers = [...store.users];
  const prevProgress = [...store.progress];

  try {
    // 1. Unauthenticated -> 401
    const unauthReq = new NextRequest(
      "http://localhost:3000/api/reports/learners?company=AGE",
    );
    const unauthRes = await GET(unauthReq);
    assert.equal(unauthRes.status, 401);

    // 2. Employee -> 403
    const employeeToken = signSession("learner-1", "employee");
    const empReq = new NextRequest(
      "http://localhost:3000/api/reports/learners?company=AGE",
      {
        headers: { Authorization: `Bearer ${employeeToken}` },
      },
    );
    const empRes = await GET(empReq);
    assert.equal(empRes.status, 403);

    // 3. Missing company or company=ALL -> 400 (strict company required)
    const adminToken = signSession("demo-admin", "admin");
    const missingCompRes = await GET(
      new NextRequest("http://localhost:3000/api/reports/learners", {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    assert.equal(missingCompRes.status, 400);

    const allCompRes = await GET(
      new NextRequest("http://localhost:3000/api/reports/learners?company=ALL", {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    assert.equal(allCompRes.status, 400);

    // 4. Instructor in AGE cannot query ABM -> 403
    const instructorId = "instructor-age-only";
    store.users.push({
      id: instructorId,
      empId: "EMP-INST-1",
      name: "อาจารย์ผู้จัดการเรียน",
      email: "instructor@age.co.th",
      role: "instructor",
      company: "AGE",
    });

    const instructorToken = signSession(instructorId, "instructor");
    const crossCompRes = await GET(
      new NextRequest("http://localhost:3000/api/reports/learners?company=ABM", {
        headers: { Authorization: `Bearer ${instructorToken}` },
      }),
    );
    assert.equal(crossCompRes.status, 403);

    // 5. Instructor in AGE querying AGE -> 200 with grouped employees + raw rows
    const targetCourse = store.courses.find(
      (c) => (c.company || "AGE") === "AGE",
    );
    assert.ok(targetCourse, "Expected at least one AGE course in demo store");

    store.progress.push({
      userId: instructorId,
      courseId: targetCourse.id,
      completed: targetCourse.lessons.map((l) => l.id),
      passed: false,
      quizScore: 1,
      quizTotal: 5,
      updatedAt: new Date().toISOString(),
    });

    const okRes = await GET(
      new NextRequest(
        `http://localhost:3000/api/reports/learners?company=age&courseId=${encodeURIComponent(targetCourse.id)}&search=EMP-INST-1`,
        {
          headers: { Authorization: `Bearer ${instructorToken}` },
        },
      ),
    );
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.ok, true);
    assert.equal(body.company, "AGE");
    assert.equal(body.employees.length, 1);
    assert.equal(body.employees[0].empId, "EMP-INST-1");
    assert.equal(body.rows.length, 1);
    assert.equal(body.rows[0].quizScore, 1);
    assert.equal(body.rows[0].quizTotal, 5);
    assert.equal(body.rows[0].quizPercent, 20);
    assert.equal(body.rows[0].testStatus, "ไม่ผ่าน");
  } finally {
    store.users = prevUsers;
    store.progress = prevProgress;
  }
});
