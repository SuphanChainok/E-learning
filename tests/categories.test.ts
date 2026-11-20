import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET as getCategories, POST as postCategory } from "../app/api/categories/route.ts";
import { signSession, validateCourse } from "../lib/security.ts";

test("GET /api/categories returns default categories and POST /api/categories creates unique custom categories", async () => {
  const adminToken = signSession("demo-admin", "admin");
  const learnerToken = signSession("demo-learner", "employee");
  const uniqueCatName = `การบริหารโครงการ ${Date.now()}`;

  // 1. Unauthorized learner cannot create category
  const forbiddenReq = new NextRequest("http://127.0.0.1:3000/api/categories", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: `aag_session=${learnerToken}`,
    },
    body: JSON.stringify({ name: uniqueCatName, companyCode: "AGE" }),
  });
  const forbiddenRes = await postCategory(forbiddenReq);
  assert.equal(forbiddenRes.status, 403);

  // 2. Admin creates new custom category
  const createReq = new NextRequest("http://127.0.0.1:3000/api/categories", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: `aag_session=${adminToken}`,
    },
    body: JSON.stringify({ name: uniqueCatName, companyCode: "CD-USA" }),
  });
  const createRes = await postCategory(createReq);
  assert.equal(createRes.status, 201);
  const createdData = await createRes.json();
  assert.equal(createdData.ok, true);
  assert.equal(createdData.category.name, uniqueCatName);
  assert.equal(createdData.category.companyCode, "CD-USA");

  // 3. Duplicate category name is rejected with HTTP 409
  const dupReq = new NextRequest("http://127.0.0.1:3000/api/categories", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: `aag_session=${adminToken}`,
    },
    body: JSON.stringify({
      name: `  ${uniqueCatName}  `,
      companyCode: "cd-usa",
    }),
  });
  const dupRes = await postCategory(dupReq);
  assert.equal(dupRes.status, 409);

  // 4. GET /api/categories?company=CD-USA includes default + new custom category
  const getReq = new NextRequest(
    "http://127.0.0.1:3000/api/categories?company=CD-USA",
  );
  const getRes = await getCategories(getReq);
  assert.equal(getRes.status, 200);
  const listData = await getRes.json();
  assert.equal(listData.ok, true);
  assert.ok(listData.names.includes("ความปลอดภัย"));
  assert.ok(listData.names.includes(uniqueCatName));

  // 5. validateCourse accepts custom category with no enum lock
  const validated = validateCourse({
    title: "คอร์สหมวดหมู่กำหนดเอง",
    description: "ทดสอบหมวดหมู่ใหม่",
    category: uniqueCatName,
    company: "CD-USA",
    lessons: [{ title: "บทที่ 1", content: "เนื้อหา", minutes: 10 }],
    quiz: { question: "คำถาม?", options: ["ก", "ข", "ค"], answer: 0 },
  });
  assert.equal(validated.category, uniqueCatName);
});
