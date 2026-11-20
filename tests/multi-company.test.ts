import test from "node:test";
import assert from "node:assert/strict";
import { allCourses, mutateCourse } from "../lib/store.ts";
import { resolveCourseCompany, type Company } from "../lib/types.ts";
import { validateCourse } from "../lib/security.ts";
import { NextRequest } from "next/server";
import {
  GET as getCoursesRoute,
  POST as postCoursesRoute,
} from "../app/api/courses/route.ts";
import { signSession } from "../lib/security.ts";
import { getCourseCoverImage, isVideoMedia } from "../components/CourseCard.tsx";
import { userBy } from "../lib/store.ts";

test("resolveCourseCompany correctly identifies company or falls back", () => {
  assert.equal(resolveCourseCompany({ company: "ABM" }), "ABM");
  assert.equal(resolveCourseCompany({ company: "AAG+" }), "AAG+");
  assert.equal(resolveCourseCompany({ company: "AGE" }), "AGE");
  assert.equal(resolveCourseCompany({ id: "welcome-aag" }), "AAG+");
  assert.equal(resolveCourseCompany({ id: "video-learning-demo" }), "AAG+");
  assert.equal(resolveCourseCompany({ id: "cyber-awareness" }), "ABM");
  assert.equal(resolveCourseCompany({ id: "other-legacy-course" }), "AGE");
});

test("allCourses filters by company strictly", async () => {
  const abmCourses = await allCourses({ company: "ABM" });
  assert.ok(abmCourses.length > 0, "Should have ABM courses");
  for (const c of abmCourses) {
    assert.equal(c.company, "ABM", "Every course returned must be ABM");
  }

  const ageCourses = await allCourses({ company: "AGE" });
  assert.ok(ageCourses.length > 0, "Should have AGE courses");
  for (const c of ageCourses) {
    assert.equal(c.company, "AGE", "Every course returned must be AGE");
  }

  const aagCourses = await allCourses({ company: "AAG+" });
  assert.ok(aagCourses.length > 0, "Should have AAG+ courses");
  for (const c of aagCourses) {
    assert.equal(c.company, "AAG+", "Every course returned must be AAG+");
  }
});

test("validateCourse sets company properly", () => {
  const base = {
    title: "คอร์สทดสอบระบบ",
    description: "ทดสอบคำอธิบาย",
    lessons: [{ title: "บทที่ 1", content: "เนื้อหา", minutes: 10 }],
    quiz: { question: "ข้อใดถูกต้อง?", options: ["ก", "ข", "ค"], answer: 0 },
  };

  const abmValid = validateCourse({ ...base, company: "ABM" });
  assert.equal(abmValid.company, "ABM");

  const aagValid = validateCourse({ ...base, company: "AAG+" });
  assert.equal(aagValid.company, "AAG+");

  const ageValid = validateCourse({ ...base, company: "AGE" });
  assert.equal(ageValid.company, "AGE");

  // Dynamic custom company codes are preserved and normalized to uppercase
  const customLower = validateCourse({ ...base, company: "cd" });
  assert.equal(customLower.company, "CD");
  assert.equal(customLower.companyId, "CD");

  const customHyphen = validateCourse({ ...base, company: "cd-usa" });
  assert.equal(customHyphen.company, "CD-USA");
  assert.equal(customHyphen.companyId, "CD-USA");
  assert.equal(customHyphen.companyCode, "CD-USA");

  const customViaCompanyCode = validateCourse({ ...base, companyCode: "  cd-usa  " });
  assert.equal(customViaCompanyCode.company, "CD-USA");
  assert.equal(customViaCompanyCode.companyId, "CD-USA");
  assert.equal(customViaCompanyCode.companyCode, "CD-USA");

  // Omitted or blank company defaults to AGE
  const defaultValid = validateCourse({ ...base, company: "   " });
  assert.equal(defaultValid.company, "AGE");
  assert.equal(defaultValid.companyId, "AGE");
});

test("POST /api/courses and GET /api/courses persist and filter dynamic company (CD-USA) with multi-question quizzes", async () => {
  const sessionToken = signSession("demo-admin", "admin");
  const createReq = new NextRequest("http://127.0.0.1:3000/api/courses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: `aag_session=${sessionToken}`,
    },
    body: JSON.stringify({
      title: "หลักสูตรความปลอดภัย CD-USA",
      description: "คอร์สสำหรับพนักงานบริษัท CD-USA",
      category: "ความปลอดภัย",
      instructor: "CD-USA Academy",
      company: "cd-usa",
      companyId: "cd-usa",
      color: "mint",
      lessons: [
        {
          title: "บทที่ 1 มาตรฐานความปลอดภัย",
          content: "เนื้อหาบทเรียนที่ 1",
          minutes: 10,
        },
      ],
      quiz: {
        question: "ข้อใดคืออุปกรณ์ป้องกันส่วนบุคคล?",
        options: ["หมวกนิรภัย", "รองเท้าแตะ", "เสื้อยืด", "นาฬิกา"],
        answer: 0,
      },
      quizzes: [
        {
          question: "ข้อใดคืออุปกรณ์ป้องกันส่วนบุคคล?",
          options: ["หมวกนิรภัย", "รองเท้าแตะ", "เสื้อยืด", "นาฬิกา"],
          answer: 0,
        },
        {
          question: "เมื่อพบเหตุผิดปกติควรทำอย่างไร?",
          options: ["เพิกเฉย", "แจ้ง จป. ทันที", "รอกลับบ้าน", "ซ่อมเอง"],
          answer: 1,
        },
      ],
    }),
  });

  const createRes = await postCoursesRoute(createReq);
  assert.equal(createRes.status, 200);
  const created = await createRes.json();
  assert.equal(created.ok, true);
  assert.equal(created.company, "CD-USA");
  assert.equal(created.companyId, "CD-USA");

  try {
    // Query with both lowercase and uppercase company code
    for (const q of ["cd-usa", "CD-USA"]) {
      const getReq = new NextRequest(
        `http://127.0.0.1:3000/api/courses?company=${encodeURIComponent(q)}`,
        {
          headers: { cookie: `aag_session=${sessionToken}` },
        },
      );
      const getRes = await getCoursesRoute(getReq);
      assert.equal(getRes.status, 200);
      const getData = await getRes.json();
      const found = getData.courses.find((c: { id: string }) => c.id === created.id);
      assert.ok(found, `Course should appear when filtering by company=${q}`);
      assert.equal(found.company, "CD-USA");
      assert.equal(found.companyId, "CD-USA");
      assert.equal(found.quizzes?.length, 2);
      assert.equal("answer" in found.quiz, false, "Public course must not expose quiz answer");
      assert.equal(
        "answer" in found.quizzes[0],
        false,
        "Public course must not expose quizzes answers",
      );
    }
  } finally {
    await mutateCourse(created.id, null, true);
  }
});

test("GET /api/courses with company query returns only matching courses for admin session", async () => {
  const sessionToken = signSession("demo-admin", "admin");
  const req = new NextRequest("http://127.0.0.1:3000/api/courses?company=ABM", {
    headers: {
      cookie: `aag_session=${sessionToken}`,
    },
  });

  const res = await getCoursesRoute(req);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.courses));
  assert.ok(data.courses.length > 0);
  for (const c of data.courses) {
    assert.equal(c.company, "ABM");
  }

  // Test AAG+ with both unencoded '+' and encoded '%2B'
  for (const queryUrl of [
    "http://127.0.0.1:3000/api/courses?company=AAG+",
    "http://127.0.0.1:3000/api/courses?company=AAG%2B",
  ]) {
    const aagReq = new NextRequest(queryUrl, {
      headers: {
        cookie: `aag_session=${sessionToken}`,
      },
    });
    const aagRes = await getCoursesRoute(aagReq);
    assert.equal(aagRes.status, 200);
    const aagData = await aagRes.json();
    assert.ok(Array.isArray(aagData.courses));
    assert.ok(aagData.courses.length > 0, `Should return AAG+ courses for ${queryUrl}`);
    for (const c of aagData.courses) {
      assert.equal(c.company, "AAG+");
    }
  }
});

test("validateCourse preserves and sanitizes course thumbnail", () => {
  const base = {
    title: "คอร์สทดสอบปก",
    description: "ทดสอบคำอธิบาย",
    lessons: [{ title: "บทที่ 1", content: "เนื้อหา", minutes: 10 }],
    quiz: { question: "ข้อใดถูกต้อง?", options: ["ก", "ข", "ค"], answer: 0 },
    thumbnail: "  /images/courses/abm-biomass.jpg  ",
  };

  const valid = validateCourse(base);
  assert.equal(valid.thumbnail, "/images/courses/abm-biomass.jpg");
});

test("getCourseCoverImage prioritizes thumbnail and falls back to company cover", () => {
  const customCourse = {
    id: "custom-1",
    title: "คอร์สปกกำหนดเอง",
    description: "คำอธิบาย",
    category: "ทั่วไป",
    color: "mint" as const,
    duration: 10,
    company: "ABM" as Company,
    lessons: [],
    thumbnail: "/images/courses/custom-uploaded.jpg",
  };
  assert.equal(
    getCourseCoverImage(customCourse),
    "/images/courses/custom-uploaded.jpg",
  );

  const abmFallbackCourse = {
    id: "abm-generic-1",
    title: "คอร์สทั่วไป ABM",
    description: "คำอธิบาย",
    category: "ทั่วไป",
    color: "mint" as const,
    duration: 10,
    company: "ABM" as Company,
    lessons: [],
  };
  assert.equal(
    getCourseCoverImage(abmFallbackCourse),
    "/images/courses/fallback-abm.jpg",
  );

  const aagFallbackCourse = {
    id: "aag-generic-1",
    title: "คอร์สทั่วไป AAG+",
    description: "คำอธิบาย",
    category: "ทั่วไป",
    color: "mint" as const,
    duration: 10,
    company: "AAG+" as Company,
    lessons: [],
  };
  assert.equal(
    getCourseCoverImage(aagFallbackCourse),
    "/images/courses/fallback-aag.jpg",
  );

  const ageFallbackCourse = {
    id: "age-generic-1",
    title: "คอร์สทั่วไป AGE",
    description: "คำอธิบาย",
    category: "ทั่วไป",
    color: "mint" as const,
    duration: 10,
    company: "AGE" as Company,
    lessons: [],
  };
  assert.equal(
    getCourseCoverImage(ageFallbackCourse),
    "/images/courses/fallback-age.jpg",
  );
});

test("userBy retrieves demo user and admin user without failure", async () => {
  const demoLearner = await userBy("email", "learner@aag.demo");
  assert.ok(demoLearner, "Demo learner must exist");
  assert.equal(demoLearner?.role, "employee");

  const demoAdmin = await userBy("email", "admin@aag.demo");
  assert.ok(demoAdmin, "Demo admin must exist");
  assert.equal(demoAdmin?.role, "admin");
});

test("isVideoMedia identifies video formats correctly", () => {
  assert.equal(isVideoMedia("/videos/preview.mp4"), true);
  assert.equal(isVideoMedia("/videos/teaser.webm"), true);
  assert.equal(isVideoMedia("/videos/intro.mov"), true);
  assert.equal(isVideoMedia("/images/courses/aag-zeekr.jpg"), false);
  assert.equal(isVideoMedia("/images/courses/abm-biomass.png"), false);
  assert.equal(isVideoMedia(""), false);
  assert.equal(isVideoMedia(undefined), false);
});

test("sortCoursesLatestFirst sorts newly created courses ahead of default courses", async () => {
  const { sortCoursesLatestFirst } = await import("../lib/store.ts");
  const testList = [
    { id: "age-safety", createdAt: "2024-01-01T00:00:00.000Z" },
    { id: "newly-created-1", createdAt: "2026-11-13T10:00:00.000Z" },
    { id: "digital-productivity" },
    { id: "newly-created-2", createdAt: "2026-11-13T12:00:00.000Z" },
  ];
  const sorted = sortCoursesLatestFirst(testList);
  assert.equal(sorted[0].id, "newly-created-2", "Newest course must be first");
  assert.equal(sorted[1].id, "newly-created-1", "Second newest course must be second");
});
