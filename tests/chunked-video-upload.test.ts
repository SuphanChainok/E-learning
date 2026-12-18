import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { readFile, unlink, access } from "node:fs/promises";
import { join } from "node:path";
import { signSession, validateCourse } from "../lib/security.ts";
import { courses } from "../lib/data.ts";
import {
  POST as uploadChunkPost,
  DELETE as uploadChunkDelete,
} from "../app/api/admin/upload-video/route.ts";
import {
  GET as streamVideoGet,
  HEAD as streamVideoHead,
} from "../app/api/videos/[filename]/route.ts";

function buildChunkForm(params: {
  uploadId: string;
  chunkIndex: number;
  totalChunks: number;
  filename: string;
  data: Uint8Array;
  prefix?: string;
}) {
  const fd = new FormData();
  fd.append("uploadId", params.uploadId);
  fd.append("chunkIndex", String(params.chunkIndex));
  fd.append("totalChunks", String(params.totalChunks));
  fd.append("filename", params.filename);
  if (params.prefix) fd.append("prefix", params.prefix);
  const bytes = new Uint8Array(params.data);
  fd.append("chunk", new Blob([bytes], { type: "video/mp4" }), params.filename);
  return fd;
}

test("POST /api/admin/upload-video enforces RBAC, assembles chunks idempotently, and streams via HTTP Range 206", async () => {
  const adminCookie = `aag_session=${encodeURIComponent(signSession("demo-admin", "admin", "AGE"))}`;
  const learnerCookie = `aag_session=${encodeURIComponent(signSession("demo-learner", "employee", "AGE"))}`;

  const createdFiles: string[] = [];

  try {
    // 1. Unauthenticated -> 401
    const unauthRes = await uploadChunkPost(
      new NextRequest("http://127.0.0.1:3000/api/admin/upload-video", {
        method: "POST",
        body: buildChunkForm({
          uploadId: "unauth-test-001",
          chunkIndex: 0,
          totalChunks: 1,
          filename: "clip.mp4",
          data: new Uint8Array([1, 2, 3]),
        }),
      }),
    );
    assert.equal(unauthRes.status, 401);

    // 2. Employee -> 403
    const empRes = await uploadChunkPost(
      new NextRequest("http://127.0.0.1:3000/api/admin/upload-video", {
        method: "POST",
        headers: { cookie: learnerCookie },
        body: buildChunkForm({
          uploadId: "emp-denied-001",
          chunkIndex: 0,
          totalChunks: 1,
          filename: "clip.mp4",
          data: new Uint8Array([1, 2, 3]),
        }),
      }),
    );
    assert.equal(empRes.status, 403);

    // 3. Multi-chunk upload (3 chunks + duplicate retry of chunk 1)
    const uploadId = `chunktest_${Date.now()}`;
    const part0 = Buffer.from("0123456789ABCDEF");
    const part1 = Buffer.from("GHIJKLMNOPQRSTUV");
    const part2 = Buffer.from("WXYZ-FINAL-CHUNK!");
    const expectedFull = Buffer.concat([part0, part1, part2]);

    const res0 = await uploadChunkPost(
      new NextRequest("http://127.0.0.1:3000/api/admin/upload-video", {
        method: "POST",
        headers: { cookie: adminCookie },
        body: buildChunkForm({
          uploadId,
          chunkIndex: 0,
          totalChunks: 3,
          filename: "training-large.mov",
          data: part0,
        }),
      }),
    );
    assert.equal(res0.status, 200);
    assert.equal((await res0.json()).completed, false);

    const res1 = await uploadChunkPost(
      new NextRequest("http://127.0.0.1:3000/api/admin/upload-video", {
        method: "POST",
        headers: { cookie: adminCookie },
        body: buildChunkForm({
          uploadId,
          chunkIndex: 1,
          totalChunks: 3,
          filename: "training-large.mov",
          data: part1,
        }),
      }),
    );
    assert.equal(res1.status, 200);
    assert.equal((await res1.json()).completed, false);

    // Retry chunk 1 (must be idempotent, not duplicate bytes)
    const res1Retry = await uploadChunkPost(
      new NextRequest("http://127.0.0.1:3000/api/admin/upload-video", {
        method: "POST",
        headers: { cookie: adminCookie },
        body: buildChunkForm({
          uploadId,
          chunkIndex: 1,
          totalChunks: 3,
          filename: "training-large.mov",
          data: part1,
        }),
      }),
    );
    assert.equal(res1Retry.status, 200);

    // Final chunk 2
    const res2 = await uploadChunkPost(
      new NextRequest("http://127.0.0.1:3000/api/admin/upload-video", {
        method: "POST",
        headers: { cookie: adminCookie },
        body: buildChunkForm({
          uploadId,
          chunkIndex: 2,
          totalChunks: 3,
          filename: "training-large.mov",
          data: part2,
        }),
      }),
    );
    assert.equal(res2.status, 200);
    const finalData = await res2.json();
    assert.equal(finalData.ok, true);
    assert.equal(finalData.completed, true);
    assert.ok(finalData.url.startsWith("/api/videos/upload-"));
    assert.ok(finalData.url.endsWith(".mov"));
    assert.equal(finalData.size, expectedFull.length);
    createdFiles.push(finalData.filename);

    // Verify assembled bytes match exactly
    const diskBytes = await readFile(
      join(process.cwd(), "public", "videos", finalData.filename),
    );
    assert.deepEqual(diskBytes, expectedFull);

    // 4. HEAD /api/videos/[filename]
    const headRes = await streamVideoHead(
      new NextRequest(`http://127.0.0.1:3000/api/videos/${finalData.filename}`, {
        method: "HEAD",
      }),
      { params: Promise.resolve({ filename: finalData.filename }) },
    );
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get("content-type"), "video/quicktime");
    assert.equal(headRes.headers.get("accept-ranges"), "bytes");
    assert.equal(headRes.headers.get("content-length"), String(expectedFull.length));

    // 5. GET with HTTP Range (206 Partial Content)
    const rangeRes = await streamVideoGet(
      new NextRequest(`http://127.0.0.1:3000/api/videos/${finalData.filename}`, {
        method: "GET",
        headers: { range: "bytes=10-25" },
      }),
      { params: Promise.resolve({ filename: finalData.filename }) },
    );
    assert.equal(rangeRes.status, 206);
    assert.equal(
      rangeRes.headers.get("content-range"),
      `bytes 10-25/${expectedFull.length}`,
    );
    assert.equal(rangeRes.headers.get("content-length"), "16");
    const rangeBody = Buffer.from(await rangeRes.arrayBuffer());
    assert.deepEqual(rangeBody, expectedFull.subarray(10, 26));

    // 6. GET with open-ended Range (bytes=32-)
    const tailRes = await streamVideoGet(
      new NextRequest(`http://127.0.0.1:3000/api/videos/${finalData.filename}`, {
        method: "GET",
        headers: { range: "bytes=32-" },
      }),
      { params: Promise.resolve({ filename: finalData.filename }) },
    );
    assert.equal(tailRes.status, 206);
    const tailBody = Buffer.from(await tailRes.arrayBuffer());
    assert.deepEqual(tailBody, expectedFull.subarray(32));

    // 7. Out-of-bounds Range -> 416
    const oobRes = await streamVideoGet(
      new NextRequest(`http://127.0.0.1:3000/api/videos/${finalData.filename}`, {
        method: "GET",
        headers: { range: "bytes=9999-10000" },
      }),
      { params: Promise.resolve({ filename: finalData.filename }) },
    );
    assert.equal(oobRes.status, 416);

    // 8. Path traversal blocked -> 400
    const badRes = await streamVideoGet(
      new NextRequest("http://127.0.0.1:3000/api/videos/..%2Fpackage.json"),
      { params: Promise.resolve({ filename: "../package.json" }) },
    );
    assert.equal(badRes.status, 400);

    // 9. DELETE cleans up aborted partial upload
    const abortId = `aborttest_${Date.now()}`;
    await uploadChunkPost(
      new NextRequest("http://127.0.0.1:3000/api/admin/upload-video", {
        method: "POST",
        headers: { cookie: adminCookie },
        body: buildChunkForm({
          uploadId: abortId,
          chunkIndex: 0,
          totalChunks: 2,
          filename: "aborted.mp4",
          data: part0,
        }),
      }),
    );
    const delRes = await uploadChunkDelete(
      new NextRequest(
        `http://127.0.0.1:3000/api/admin/upload-video?uploadId=${abortId}`,
        { method: "DELETE", headers: { cookie: adminCookie } },
      ),
    );
    assert.equal(delRes.status, 200);
    await assert.rejects(
      access(join(process.cwd(), "public", "videos", ".chunks", `${abortId}.part`)),
    );
  } finally {
    for (const f of createdFiles) {
      await unlink(join(process.cwd(), "public", "videos", f)).catch(() => {});
    }
  }
});

test("validateCourse accepts /api/videos/*.mp4|webm|mov and rejects Base64 video payloads", () => {
  const validDraft = structuredClone(courses[0]);
  validDraft.lessons[0].videoUrl = "/api/videos/upload-1700000000-abc12345.mov";
  validDraft.lessons[0].videoDurationSeconds = 120;
  const validated = validateCourse(validDraft);
  assert.equal(
    validated.lessons[0].videoUrl,
    "/api/videos/upload-1700000000-abc12345.mov",
  );

  const base64Lesson = structuredClone(courses[0]);
  base64Lesson.lessons[0].videoUrl = "data:video/mp4;base64,AAAAIGZ0eXA=";
  assert.throws(() => validateCourse(base64Lesson), /Base64/i);

  const base64Cover = structuredClone(courses[0]);
  base64Cover.thumbnail = "data:video/mp4;base64,AAAAIGZ0eXA=";
  assert.throws(() => validateCourse(base64Cover), /Base64/i);
});
