import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { resolveCertificateSignatory } from "../lib/types.ts";
import {
  MAX_SIGNATURE_FILE_BYTES,
  deleteSignatureFileByUrl,
  extractSignatureFilenameFromUrl,
  validateSignatureImageUpload,
} from "../lib/signature.ts";
import { signSession, validateCourse } from "../lib/security.ts";
import { getProgress, mutateCourse, saveProgress } from "../lib/store.ts";
import {
  POST as uploadSignaturePOST,
  DELETE as deleteSignatureDELETE,
} from "../app/api/uploads/signature/route.ts";
import { GET as serveSignatureGET } from "../app/api/signatures/[filename]/route.ts";
import { POST as apiPOST } from "../app/api/[...path]/route.ts";

// 1x1 transparent PNG
const SAMPLE_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex",
);

test("validateSignatureImageUpload validates PNG/JPG/WebP, magic bytes, and 2MB size limit", () => {
  const okPng = validateSignatureImageUpload({
    fileName: "director-sign.png",
    mimeType: "image/png",
    buffer: SAMPLE_PNG,
  });
  assert.equal(okPng.ok, true);
  if (okPng.ok) assert.equal(okPng.ext, "png");

  const tooBig = validateSignatureImageUpload({
    fileName: "big.png",
    mimeType: "image/png",
    buffer: Buffer.concat([
      SAMPLE_PNG,
      Buffer.alloc(MAX_SIGNATURE_FILE_BYTES + 10),
    ]),
  });
  assert.equal(tooBig.ok, false);

  const badExt = validateSignatureImageUpload({
    fileName: "script.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg></svg>", "utf8"),
  });
  assert.equal(badExt.ok, false);

  const spoofedPng = validateSignatureImageUpload({
    fileName: "fake.png",
    mimeType: "image/png",
    buffer: Buffer.from("not-a-real-png-binary-content", "utf8"),
  });
  assert.equal(spoofedPng.ok, false);
});

test("POST/DELETE /api/uploads/signature and GET /api/signatures/[filename] enforce RBAC, serve files, and clean up old files", async () => {
  const adminToken = signSession("demo-admin", "admin");
  const learnerToken = signSession("demo-learner", "employee");
  let firstUrl = "";
  let secondUrl = "";

  try {
    // 1. Unauthenticated blocked with 401
    const unauthForm = new FormData();
    unauthForm.append(
      "signature",
      new File([SAMPLE_PNG], "sign.png", { type: "image/png" }),
    );
    const unauthRes = await uploadSignaturePOST(
      new NextRequest("http://127.0.0.1:3000/api/uploads/signature", {
        method: "POST",
        body: unauthForm,
      }),
    );
    assert.equal(unauthRes.status, 401);

    // 2. Employee blocked with 403
    const empForm = new FormData();
    empForm.append(
      "signature",
      new File([SAMPLE_PNG], "sign.png", { type: "image/png" }),
    );
    const empRes = await uploadSignaturePOST(
      new NextRequest("http://127.0.0.1:3000/api/uploads/signature", {
        method: "POST",
        headers: { cookie: `aag_session=${learnerToken}` },
        body: empForm,
      }),
    );
    assert.equal(empRes.status, 403);

    // 3. Admin uploads first PNG signature
    const form1 = new FormData();
    form1.append(
      "signature",
      new File([SAMPLE_PNG], "director.png", { type: "image/png" }),
    );
    const res1 = await uploadSignaturePOST(
      new NextRequest("http://127.0.0.1:3000/api/uploads/signature", {
        method: "POST",
        headers: { cookie: `aag_session=${adminToken}` },
        body: form1,
      }),
    );
    assert.equal(res1.status, 200);
    const data1 = await res1.json();
    assert.equal(data1.ok, true);
    assert.match(data1.url, /^\/api\/signatures\/sig-.*\.png\?t=\d+$/);
    firstUrl = data1.url;

    // 4. GET /api/signatures/[filename] streams PNG cleanly with CORS + Content-Type
    const filename1 = extractSignatureFilenameFromUrl(firstUrl)!;
    const serveRes1 = await serveSignatureGET(
      new NextRequest(`http://127.0.0.1:3000/api/signatures/${filename1}`),
      { params: Promise.resolve({ filename: filename1 }) },
    );
    assert.equal(serveRes1.status, 200);
    assert.equal(serveRes1.headers.get("content-type"), "image/png");
    assert.equal(serveRes1.headers.get("access-control-allow-origin"), "*");
    const bytes = Buffer.from(await serveRes1.arrayBuffer());
    assert.deepEqual(bytes, SAMPLE_PNG);

    // 5. Replacing signature with previousUrl deletes old unreferenced file from disk
    const form2 = new FormData();
    form2.append(
      "signature",
      new File([SAMPLE_PNG], "director-new.png", { type: "image/png" }),
    );
    form2.append("previousUrl", firstUrl);
    const res2 = await uploadSignaturePOST(
      new NextRequest("http://127.0.0.1:3000/api/uploads/signature", {
        method: "POST",
        headers: { cookie: `aag_session=${adminToken}` },
        body: form2,
      }),
    );
    assert.equal(res2.status, 200);
    const data2 = await res2.json();
    secondUrl = data2.url;

    const oldFileCheck = await serveSignatureGET(
      new NextRequest(`http://127.0.0.1:3000/api/signatures/${filename1}`),
      { params: Promise.resolve({ filename: filename1 }) },
    );
    assert.equal(oldFileCheck.status, 404);

    // 6. DELETE /api/uploads/signature removes second file from disk
    const delRes = await deleteSignatureDELETE(
      new NextRequest("http://127.0.0.1:3000/api/uploads/signature", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          cookie: `aag_session=${adminToken}`,
        },
        body: JSON.stringify({ url: secondUrl }),
      }),
    );
    assert.equal(delRes.status, 200);
    const delData = await delRes.json();
    assert.equal(delData.ok, true);
    assert.equal(delData.deleted, true);

    const filename2 = extractSignatureFilenameFromUrl(secondUrl)!;
    const secondFileCheck = await serveSignatureGET(
      new NextRequest(`http://127.0.0.1:3000/api/signatures/${filename2}`),
      { params: Promise.resolve({ filename: filename2 }) },
    );
    assert.equal(secondFileCheck.status, 404);
  } finally {
    if (firstUrl) await deleteSignatureFileByUrl(firstUrl);
    if (secondUrl) await deleteSignatureFileByUrl(secondUrl);
  }
});

test("Certificate snapshot preserves original signatory on issued certificates even after course signatory changes", async () => {
  const courseId = `cert-sig-course-${Date.now()}`;
  const adminToken = signSession("demo-admin", "admin");

  const courseDataA = validateCourse({
    title: "หลักสูตรทดสอบผู้รับรองใบประกาศฯ",
    description: "ทดสอบ",
    category: "ความปลอดภัย",
    company: "AGE",
    instructor: "AGE Academy",
    passingScore: 70,
    certificateSignatoryName: "นายสมชาย ใจดี",
    certificateSignatoryTitle: "ผู้อำนวยการฝ่ายทรัพยากรบุคคล",
    certificateSignatureUrl: "/api/signatures/sig-demo-a.png?t=12345",
    lessons: [
      {
        id: "l-1",
        title: "บทที่ 1",
        content: "เนื้อหา",
        minutes: 5,
        videoUrl: "",
      },
    ],
    quiz: {
      question: "ข้อ 1",
      options: ["ถูก", "ผิด"],
      answer: 0,
    },
  });

  assert.equal(courseDataA.certificateSignatoryName, "นายสมชาย ใจดี");
  assert.equal(
    courseDataA.certificateSignatoryTitle,
    "ผู้อำนวยการฝ่ายทรัพยากรบุคคล",
  );
  assert.equal(
    courseDataA.certificateSignatureUrl,
    "/api/signatures/sig-demo-a.png?t=12345",
  );

  // Reject unsafe signature URL
  assert.throws(() =>
    validateCourse({
      ...courseDataA,
      certificateSignatureUrl: "javascript:alert(1)",
    }),
  );

  await mutateCourse(courseId, courseDataA);

  try {
    await saveProgress("demo-admin", courseId, { lessonId: "l-1" });

    // Learner passes quiz -> Snapshot A is saved
    const quizRes = await apiPOST(
      new NextRequest("http://127.0.0.1:3000/api/quiz", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `aag_session=${adminToken}`,
        },
        body: JSON.stringify({ courseId, answers: [0] }),
      }),
      { params: Promise.resolve({ path: ["quiz"] }) },
    );
    assert.equal(quizRes.status, 200);
    const quizData = await quizRes.json();
    assert.equal(quizData.passed, true);

    const progressList = await getProgress("demo-admin");
    const issuedRec = progressList.find((p) => p.courseId === courseId);
    assert.equal(issuedRec?.signatoryName, "นายสมชาย ใจดี");
    assert.equal(issuedRec?.signatoryTitle, "ผู้อำนวยการฝ่ายทรัพยากรบุคคล");
    assert.equal(
      issuedRec?.signatureUrl,
      "/api/signatures/sig-demo-a.png?t=12345",
    );

    // Admin updates course later to Signatory B
    const courseDataB = {
      ...courseDataA,
      certificateSignatoryName: "นางสาวสุนิสา รักเรียน",
      certificateSignatoryTitle: "กรรมการผู้จัดการ",
      certificateSignatureUrl: "/api/signatures/sig-demo-b.png?t=99999",
    };

    // Previously issued certificate MUST still resolve to Snapshot A
    const resolvedOldCert = resolveCertificateSignatory({
      snapshot: issuedRec,
      course: courseDataB,
    });
    assert.equal(resolvedOldCert.signatoryName, "นายสมชาย ใจดี");
    assert.equal(resolvedOldCert.signatoryTitle, "ผู้อำนวยการฝ่ายทรัพยากรบุคคล");
    assert.equal(
      resolvedOldCert.signatureUrl,
      "/api/signatures/sig-demo-a.png?t=12345",
    );

    // Legacy certificate (without snapshot) when course has signatory data
    const legacyFromCourse = resolveCertificateSignatory({
      snapshot: { signatoryName: undefined },
      course: courseDataB,
    });
    assert.equal(legacyFromCourse.includeSignatory, true);
    assert.equal(legacyFromCourse.signatoryName, "นางสาวสุนิสา รักเรียน");

    // Course with includeCertificateSignatory = false MUST hide signatory (no fallback to company or default HR Director)
    const disabledCourse = resolveCertificateSignatory({
      snapshot: null,
      course: {
        includeCertificateSignatory: false,
        certificateSignatoryName: "นายเก่า",
      },
      company: {
        certificateSignatoryName: "ผู้บริหารบริษัท",
        certificateSignatoryTitle: "ประธานเจ้าหน้าที่บริหาร",
        certificateSignatureUrl: "/api/signatures/company-default.png",
      },
    });
    assert.equal(disabledCourse.includeSignatory, false);
    assert.equal(disabledCourse.signatoryName, "");
    assert.equal(disabledCourse.signatoryTitle, "");
    assert.equal(disabledCourse.signatureUrl, "");

    // Course with includeCertificateSignatory = true but empty course fields can inherit company default
    const enabledFromCompany = resolveCertificateSignatory({
      snapshot: null,
      course: { includeCertificateSignatory: true },
      company: {
        certificateSignatoryName: "ผู้บริหารบริษัท",
        certificateSignatoryTitle: "ประธานเจ้าหน้าที่บริหาร",
        certificateSignatureUrl: "/api/signatures/company-default.png",
      },
    });
    assert.equal(enabledFromCompany.includeSignatory, true);
    assert.equal(enabledFromCompany.signatoryName, "ผู้บริหารบริษัท");
    assert.equal(
      enabledFromCompany.signatureUrl,
      "/api/signatures/company-default.png",
    );

    // Course with no signatory enabled and no data -> hidden (no fallback to HR Director)
    const emptyDefault = resolveCertificateSignatory({
      snapshot: null,
      course: {},
      company: {},
    });
    assert.equal(emptyDefault.includeSignatory, false);
    assert.equal(emptyDefault.signatoryName, "");
    assert.equal(emptyDefault.signatoryTitle, "");
    assert.equal(emptyDefault.signatureUrl, "");

    // validateCourse defaults includeCertificateSignatory to false when no signatory is supplied
    const noSigCourse = validateCourse({
      title: "คอร์สไม่มีผู้รับรอง",
      description: "ทดสอบ",
      category: "ความปลอดภัย",
      company: "AGE",
      instructor: "AGE Academy",
      lessons: [
        { id: "l-1", title: "บทที่ 1", content: "เนื้อหา", minutes: 5, videoUrl: "" },
      ],
      quiz: { question: "Q", options: ["A", "B"], answer: 0 },
    });
    assert.equal(noSigCourse.includeCertificateSignatory, false);
    assert.equal(noSigCourse.certificateSignatoryName, undefined);
  } finally {
    await mutateCourse(courseId, null, true);
  }
});
