import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import * as XLSX from "xlsx";
import {
  normalizeSpreadsheetRow,
  validateBulkImportRows,
} from "../lib/bulk-user-import.ts";
import { signSession, verifyPassword } from "../lib/security.ts";
import { memory } from "../lib/store.ts";
import { POST as importUsersPost } from "../app/api/admin/users/import/route.ts";
import { POST as apiPost } from "../app/api/[...path]/route.ts";

test("Spreadsheet parser and validator catch missing/invalid/duplicate rows and normalize defaults", () => {
  // Build an in-memory .xlsx file using SheetJS and parse it back
  const sheet = XLSX.utils.json_to_sheet([
    {
      userId: " BulkEmp01 ",
      password: "Password@1234",
      name: "",
      email: "",
      role: "",
    },
    {
      userId: "bulk emp 02",
      password: "Password@1234",
      name: "มีเว้นวรรค",
      email: "",
      role: "EMPLOYEE",
    },
    {
      userId: "bulkemp01",
      password: "Password@5678",
      name: "ซ้ำในไฟล์",
      email: "",
      role: "EMPLOYEE",
    },
    {
      userId: "bulkemp03",
      password: "short",
      name: "รหัสสั้น",
      email: "bad-email",
      role: "INVALID_ROLE",
    },
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "Users");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  const parsedWb = XLSX.read(buffer, { type: "buffer" });
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    parsedWb.Sheets[parsedWb.SheetNames[0]],
    { defval: "", raw: false },
  );
  const normalized = rawObjects.map((obj, idx) =>
    normalizeSpreadsheetRow(obj, idx + 2),
  );
  const preview = validateBulkImportRows(normalized);

  assert.equal(preview.length, 4);

  // Row 2: valid, lowercase userId, default name=userId, default role=employee, empty email
  assert.equal(preview[0].isValid, true);
  assert.equal(preview[0].userId, "bulkemp01");
  assert.equal(preview[0].name, "bulkemp01");
  assert.equal(preview[0].role, "employee");
  assert.equal(preview[0].email, "");

  // Row 3: whitespace in userId
  assert.equal(preview[1].isValid, false);
  assert.ok(preview[1].errors.some((e) => e.includes("ช่องว่าง")));

  // Row 4: duplicate userId in file
  assert.equal(preview[2].isValid, false);
  assert.ok(preview[2].errors.some((e) => e.includes("ซ้ำกันในไฟล์")));

  // Row 5: short password + bad email + invalid role
  assert.equal(preview[3].isValid, false);
  assert.equal(preview[3].errors.length, 3);
});

test("POST /api/admin/users/import enforces admin RBAC, hashes bcrypt, skips duplicates, and assigns active company", async () => {
  const store = memory();
  const initialCount = store.users.length;

  // Pre-existing user to verify DB duplicate checks
  store.users.push({
    id: "bulk-existing-u1",
    username: "existing.emp",
    name: "Existing Employee",
    email: "existing.bulk@age.co.th",
    password: "existing-hash-value",
    isPasswordSet: true,
    isActive: true,
    role: "employee",
    company: "AGE",
    allowedCompanies: ["AGE"],
  });

  const adminCookie = `aag_session=${encodeURIComponent(signSession("demo-admin", "admin", "AAG+"))}`;
  const learnerCookie = `aag_session=${encodeURIComponent(signSession("demo-learner", "employee", "AAG+"))}`;

  try {
    // 1. Unauthenticated -> 401
    const unauthRes = await importUsersPost(
      new NextRequest("http://127.0.0.1:3000/api/admin/users/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ users: [] }),
      }),
    );
    assert.equal(unauthRes.status, 401);

    // 2. Non-admin employee -> 403
    const forbiddenRes = await importUsersPost(
      new NextRequest("http://127.0.0.1:3000/api/admin/users/import", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: learnerCookie,
        },
        body: JSON.stringify({
          users: [{ userId: "denied01", password: "Password@1234" }],
        }),
      }),
    );
    assert.equal(forbiddenRes.status, 403);

    // 3. Admin bulk import mixed batch (3 valid + 5 failed)
    const batchRes = await importUsersPost(
      new NextRequest("http://127.0.0.1:3000/api/admin/users/import", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          company: "ABM",
          users: [
            // Row 2: Valid email-less, empty name & role -> defaults
            {
              rowNumber: 2,
              userId: "BulkNoMail1",
              password: "BulkPass#1001",
              name: "",
              email: "",
              role: "",
            },
            // Row 3: Second valid email-less user with MANAGER role
            {
              rowNumber: 3,
              userId: "bulknomail2",
              password: "BulkPass#1002",
              name: "ผู้จัดการ ทดสอบ",
              email: "",
              role: "MANAGER",
            },
            // Row 4: Valid user with email & ADMIN role
            {
              rowNumber: 4,
              userId: "bulkadmin3",
              password: "BulkPass#1003",
              name: "แอดมิน นำเข้า",
              email: "BulkAdmin3@abm.co.th",
              role: "ADMIN",
            },
            // Row 5: Duplicate userId in DB -> skipped
            {
              rowNumber: 5,
              userId: "EXISTING.EMP",
              password: "BulkPass#1004",
              name: "ซ้ำฐานข้อมูล",
              email: "",
              role: "EMPLOYEE",
            },
            // Row 6: Duplicate email in DB -> skipped
            {
              rowNumber: 6,
              userId: "bulkdupmail",
              password: "BulkPass#1005",
              name: "เมลซ้ำฐานข้อมูล",
              email: "existing.bulk@age.co.th",
              role: "EMPLOYEE",
            },
            // Row 7: Duplicate userId within uploaded file -> skipped
            {
              rowNumber: 7,
              userId: "bulknomail1",
              password: "BulkPass#1006",
              name: "ซ้ำในไฟล์",
              email: "",
              role: "EMPLOYEE",
            },
            // Row 8: Whitespace in userId -> skipped
            {
              rowNumber: 8,
              userId: "has space",
              password: "BulkPass#1007",
              name: "มีช่องว่าง",
              email: "",
              role: "EMPLOYEE",
            },
            // Row 9: Short password -> skipped
            {
              rowNumber: 9,
              userId: "shortpass01",
              password: "12345",
              name: "รหัสสั้น",
              email: "",
              role: "EMPLOYEE",
            },
          ],
        }),
      }),
    );

    assert.equal(batchRes.status, 200);
    const data = await batchRes.json();
    assert.equal(data.ok, true);
    assert.equal(data.totalCount, 8);
    assert.equal(data.successCount, 3);
    assert.equal(data.failedCount, 5);
    assert.equal(data.company, "ABM");
    assert.equal(data.failedRows.length, 5);

    // Check failure reasons
    assert.equal(data.failedRows[0].rowNumber, 5);
    assert.match(data.failedRows[0].reason, /userId ซ้ำกับในระบบแล้ว/);
    assert.equal(data.failedRows[1].rowNumber, 6);
    assert.match(data.failedRows[1].reason, /อีเมลซ้ำกับในระบบแล้ว/);
    assert.equal(data.failedRows[2].rowNumber, 7);
    assert.match(data.failedRows[2].reason, /ซ้ำกันในไฟล์/);
    assert.equal(data.failedRows[3].rowNumber, 8);
    assert.match(data.failedRows[3].reason, /ช่องว่าง/);
    assert.equal(data.failedRows[4].rowNumber, 9);
    assert.match(data.failedRows[4].reason, /อย่างน้อย 10 ตัวอักษร/);

    // Verify stored user docs (bcrypt, omitted email, company assignment, defaults)
    const u1 = store.users.find((u) => u.username === "bulknomail1");
    const u2 = store.users.find((u) => u.username === "bulknomail2");
    const u3 = store.users.find((u) => u.username === "bulkadmin3");
    assert.ok(u1 && u2 && u3);

    assert.equal(u1.name, "bulknomail1");
    assert.equal(u1.role, "employee");
    assert.equal("email" in u1, false, "empty email must be omitted (undefined)");
    assert.equal(u1.company, "ABM");
    assert.equal(u1.companyId, "ABM");
    assert.deepEqual(u1.allowedCompanies, ["ABM"]);
    assert.equal(u1.isPasswordSet, true);
    assert.ok(u1.password?.startsWith("$2"));
    assert.equal(verifyPassword("BulkPass#1001", u1.password!), true);

    assert.equal(u2.role, "manager");
    assert.equal("email" in u2, false);
    assert.equal(u3.role, "admin");
    assert.equal(u3.email, "bulkadmin3@abm.co.th");

    // 4. Verify imported email-less user can immediately log in via User ID + Password
    const loginRes = await apiPost(
      new NextRequest("http://127.0.0.1:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          identifier: "BULKNOMAIL1",
          password: "BulkPass#1001",
        }),
      }),
      { params: Promise.resolve({ path: ["auth", "login"] }) },
    );
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.equal(loginData.user.username, "bulknomail1");
    assert.equal(loginData.user.company, "ABM");
    assert.equal(loginData.needsOnboarding, false);
  } finally {
    store.users.splice(initialCount);
  }
});
