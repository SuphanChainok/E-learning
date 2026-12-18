"use client";
import {
  useState,
  useEffect,
  useRef,
  type ChangeEvent,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
  type DragEvent,
} from "react";
import * as XLSX from "xlsx";
import {
  Plus,
  Trash2,
  X,
  Upload,
  Video,
  Wand2,
  Copy,
  GripVertical,
  Save,
  BookOpen,
  HelpCircle,
  Image as ImageIcon,
  Check,
  RefreshCw,
  Camera,
  FileText,
  FileSpreadsheet,
  Download,
  AlertCircle,
  ExternalLink,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Link2,
  Clock,
  Layers,
  Sparkles,
  Award,
  PenTool,
  Loader2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  type CourseDraft,
  type CourseTargetRole,
  type Company,
  type LessonType,
  type Quiz,
  COURSE_CATEGORIES,
  COMPANIES_INFO,
  ROLE_LABELS,
  DEFAULT_PASSING_SCORE,
  DEFAULT_CERTIFICATE_SIGNATORY_NAME,
  DEFAULT_CERTIFICATE_SIGNATORY_TITLE,
  resolveCoursePassingScore,
  formatFileSize,
  normalizeCompanyCode,
} from "../../lib/types";
import { useCompany } from "../../lib/company-context";
import { getGoogleDriveEmbedUrl, isGoogleDriveVideoUrl } from "../../lib/video-url";
import { getCourseCoverImage, isVideoMedia } from "../CourseCard";

interface CoverPreset {
  id: string;
  name: string;
  company: Company;
  url: string;
  category: string;
}

const PRESET_COVERS: CoverPreset[] = [
  // ABM (Biomass / Agriculture) — 6 Real ABM Photos
  {
    id: "abm-real-1",
    name: "โรงงานผลิตและระบบสายพานลำเลียงชีวมวล ABM",
    company: "ABM",
    url: "/images/courses/abm-real-1.jpg",
    category: "โรงงานและกระบวนการผลิต",
  },
  {
    id: "abm-real-2",
    name: "เครื่องจักรป้อนวัตถุดิบไม้เข้าสู่ระบบสับย่อย ABM",
    company: "ABM",
    url: "/images/courses/abm-real-2.jpg",
    category: "ปฏิบัติการเครื่องจักร",
  },
  {
    id: "abm-real-3",
    name: "ระบบสายพานลำเลียงและกองไม้สับชีวมวล ABM",
    company: "ABM",
    url: "/images/courses/abm-real-3.jpg",
    category: "คลังสินค้าและสายพานลำเลียง",
  },
  {
    id: "abm-real-4",
    name: "เชื้อเพลิงชีวมวลอัดแท่งคุณภาพสูง (Wood Pellets) ABM",
    company: "ABM",
    url: "/images/courses/abm-real-4.jpg",
    category: "ผลิตภัณฑ์ชีวมวล",
  },
  {
    id: "abm-real-5",
    name: "เชื้อเพลิงกะลาปาล์มคัดคุณภาพ (Palm Kernel Shell) ABM",
    company: "ABM",
    url: "/images/courses/abm-real-5.jpg",
    category: "ผลิตภัณฑ์ชีวมวล",
  },
  {
    id: "abm-real-6",
    name: "ถุงบิ๊กแบ็กไม้สับชีวมวลพร้อมจัดส่งอุตสาหกรรม ABM",
    company: "ABM",
    url: "/images/courses/abm-real-6.jpg",
    category: "การควบคุมคุณภาพและจัดส่ง",
  },
  // AAG+ (Automotive / EV) — 2 Real AAG+ Photos
  {
    id: "aag-real-1",
    name: "วิสัยทัศน์องค์กรและแบรนด์ยานยนต์ชั้นนำ AAG+ (Beyond the Extra Miles)",
    company: "AAG+",
    url: "/images/courses/aag-real-1.jpg",
    category: "องค์กรและผลิตภัณฑ์ยานยนต์",
  },
  {
    id: "aag-real-2",
    name: "ทีมช่างเทคนิคและศูนย์บริการมาตรฐาน AAG+ (Service Excellence)",
    company: "AAG+",
    url: "/images/courses/aag-real-2.jpg",
    category: "ทักษะช่างเทคนิคและบริการ",
  },
  // AGE (Logistics / Energy / Safety) — 8 Real AGE Photos
  {
    id: "age-real-1",
    name: "ศูนย์กระจายสินค้าและคลังพลังงานแสงอาทิตย์ AGE",
    company: "AGE",
    url: "/images/courses/age-real-1.jpg",
    category: "พลังงานและคลังสินค้า",
  },
  {
    id: "age-real-2",
    name: "ท่าเรือและการขนถ่ายสินค้าลงเรือลำเลียง AGE",
    company: "AGE",
    url: "/images/courses/age-real-2.jpg",
    category: "ท่าเรือและขนถ่ายสินค้า",
  },
  {
    id: "age-real-3",
    name: "โรงคัดแยกและระบบสายพานลำเลียงในอาคาร AGE",
    company: "AGE",
    url: "/images/courses/age-real-3.jpg",
    category: "ความปลอดภัยและโรงงาน",
  },
  {
    id: "age-real-4",
    name: "กองรถบรรทุกขนส่งสีเขียวและทีมงาน AGE",
    company: "AGE",
    url: "/images/courses/age-real-4.jpg",
    category: "โลจิสติกส์และการขนส่ง",
  },
  {
    id: "age-real-5",
    name: "เรือเดินสมุทรและกองเรือลำเลียงทางทะเล AGE",
    company: "AGE",
    url: "/images/courses/age-real-5.jpg",
    category: "การขนส่งทางทะเล",
  },
  {
    id: "age-real-6",
    name: "เครื่องจักรกลหนักและรถบรรทุกปฏิบัติงานในลานถ่านหิน AGE",
    company: "AGE",
    url: "/images/courses/age-real-6.jpg",
    category: "ปฏิบัติการเหมืองและลานกอง",
  },
  {
    id: "age-real-7",
    name: "เครื่องจักร Stacker-Reclaimer และระบบสายพานลำเลียง AGE",
    company: "AGE",
    url: "/images/courses/age-real-7.jpg",
    category: "วิศวกรรมและระบบลำเลียง",
  },
  {
    id: "age-real-8",
    name: "การบริหารจัดการลานกองถ่านหินและขบวนรถบรรทุกขนส่ง AGE",
    company: "AGE",
    url: "/images/courses/age-real-8.jpg",
    category: "การจัดการคลังและขนส่ง",
  },
];

async function captureVideoFrame(
  source: File | string,
  seekTime = 1.0,
): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";

    const isFile = typeof source !== "string";
    const objectUrl = isFile ? URL.createObjectURL(source) : source;
    video.src = objectUrl;

    let cleaned = false;
    const cleanUp = () => {
      if (!cleaned) {
        cleaned = true;
        if (isFile) {
          try {
            URL.revokeObjectURL(objectUrl);
          } catch {}
        }
      }
    };

    const timeout = setTimeout(() => {
      cleanUp();
      reject(new Error("หมดเวลาการดึงภาพจากวิดีโอ (Timeout 10s)"));
    }, 10000);

    video.onloadedmetadata = () => {
      const targetTime =
        video.duration > 0 && seekTime >= video.duration
          ? Math.max(0, video.duration / 2)
          : seekTime;
      video.currentTime = targetTime;
    };

    video.onseeked = () => {
      try {
        const width = video.videoWidth || 640;
        const height = video.videoHeight || 360;
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("ไม่สามารถสร้าง Canvas Context ได้");
        }
        ctx.drawImage(video, 0, 0, width, height);

        const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
        canvas.toBlob(
          (blob) => {
            clearTimeout(timeout);
            cleanUp();
            if (!blob) {
              reject(new Error("แปลงภาพไม่สำเร็จ"));
            } else {
              resolve({ blob, dataUrl });
            }
          },
          "image/jpeg",
          0.9,
        );
      } catch (err) {
        clearTimeout(timeout);
        cleanUp();
        reject(err);
      }
    };

    video.onerror = () => {
      clearTimeout(timeout);
      cleanUp();
      reject(new Error("ไม่สามารถเปิดวิดีโอเพื่อดึงภาพได้"));
    };
  });
}

type EditorStep = "info" | "lessons" | "quiz";

export interface CreateCourseModalProps {
  editor: CourseDraft;
  setEditor: Dispatch<SetStateAction<CourseDraft | null>>;
  isAdmin?: boolean;
  busy: boolean;
  uploadingIndex: number | null;
  uploadStatus: string;
  uploadProgress?: number | null;
  uploadCoverImage?: (
    file: File,
  ) => Promise<{ ok: boolean; url: string; filename: string }>;
  saveCourse: (e: FormEvent<HTMLFormElement>) => void | Promise<void>;
  autoFillCourseTemplate: () => void;
  autoFillQuiz: () => void;
  duplicateLesson: (index: number) => void;
  handleSingleVideoUpload: (index: number, file: File) => void | Promise<void>;
  handleBatchVideoUpload: (files: FileList | File[]) => void | Promise<void>;
  detectVideoDuration: (fileOrUrl: File | string) => Promise<number>;
}

export default function CreateCourseModal({
  editor,
  setEditor,
  isAdmin = false,
  busy,
  uploadingIndex,
  uploadStatus,
  uploadProgress = null,
  uploadCoverImage,
  saveCourse,
  autoFillCourseTemplate,
  autoFillQuiz,
  duplicateLesson,
  handleSingleVideoUpload,
  handleBatchVideoUpload,
  detectVideoDuration,
}: CreateCourseModalProps) {
  const {
    activeCompany,
    companies,
    dynamicCompanies,
    companyInfo,
    refreshCompanies,
  } = useCompany();

  // ดึงรายชื่อบริษัทล่าสุดจาก API เสมอเมื่อเปิดฟอร์มสร้าง/แก้ไขคอร์ส เพื่อให้เห็นบริษัทที่สร้างใหม่ทันที
  useEffect(() => {
    void refreshCompanies();
  }, [refreshCompanies]);

  // 1. State หลักของ 3-Step Tabbed Workspace
  const [activeStep, setActiveStep] = useState<EditorStep>("info");
  const [selectedLessonIdx, setSelectedLessonIdx] = useState(0);
  const [selectedQuizIdx, setSelectedQuizIdx] = useState(0);
  const [showCoverUrlInput, setShowCoverUrlInput] = useState(false);
  const [stepValidationMsg, setStepValidationMsg] = useState<string | null>(
    null,
  );
  const formTopRef = useRef<HTMLFormElement | null>(null);

  // State สำหรับหมวดหมู่หลักสูตรแบบไดนามิก (GET/POST /api/categories)
  const [dynamicCategories, setDynamicCategories] = useState<string[]>(
    COURSE_CATEGORIES.slice(1),
  );
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  // State สำหรับ Drag & Drop และการอัปโหลดไฟล์
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [draggedLessonIdx, setDraggedLessonIdx] = useState<number | null>(null);
  const [dragOverLessonIdx, setDragOverLessonIdx] = useState<number | null>(
    null,
  );
  const [coverFilter, setCoverFilter] = useState<"company" | "all">("company");
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverUploadError, setCoverUploadError] = useState<string | null>(null);
  const [uploadingPdfIndex, setUploadingPdfIndex] = useState<number | null>(
    null,
  );
  const [pdfUploadErrors, setPdfUploadErrors] = useState<
    Record<number, string>
  >({});
  const [draggingPdfIndex, setDraggingPdfIndex] = useState<number | null>(null);
  const quizFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingQuizFile, setIsDraggingQuizFile] = useState(false);
  const [quizImportFeedback, setQuizImportFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // State สำหรับอัปโหลด/ลบรูปลายเซ็นผู้รับรองใบประกาศนียบัตร (พับเก็บได้และเลือกเปิด-ปิดแบบไม่บังคับ)
  const signatureFileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingSignature, setUploadingSignature] = useState(false);
  const [deletingSignature, setDeletingSignature] = useState(false);
  const [signatureError, setSignatureError] = useState<string | null>(null);
  const isSignatoryEnabled =
    typeof editor.includeCertificateSignatory === "boolean"
      ? editor.includeCertificateSignatory
      : Boolean(
          editor.certificateSignatoryName?.trim() ||
            editor.certificateSignatoryTitle?.trim() ||
            editor.certificateSignatureUrl?.trim(),
        );
  const [isSignatoryExpanded, setIsSignatoryExpanded] =
    useState<boolean>(isSignatoryEnabled);

  useEffect(() => {
    setIsSignatoryExpanded(isSignatoryEnabled);
  }, [editor.id, isSignatoryEnabled]);

  // ป้องกัน index เกินขอบเขตเมื่อมีการลบตอนหรือลบข้อสอบ
  const safeLessonIdx = Math.min(
    Math.max(0, selectedLessonIdx),
    Math.max(0, editor.lessons.length - 1),
  );
  const currentLesson = editor.lessons[safeLessonIdx] || editor.lessons[0];

  const quizList: Quiz[] =
    editor.quizzes && editor.quizzes.length > 0
      ? editor.quizzes
      : [editor.quiz];
  const safeQuizIdx = Math.min(
    Math.max(0, selectedQuizIdx),
    Math.max(0, quizList.length - 1),
  );
  const currentQuiz = quizList[safeQuizIdx] || editor.quiz;

  useEffect(() => {
    if (selectedLessonIdx >= editor.lessons.length) {
      setSelectedLessonIdx(Math.max(0, editor.lessons.length - 1));
    }
  }, [editor.lessons.length, selectedLessonIdx]);

  // ซิงก์บริษัทเจ้าของคอร์สในฟอร์มให้ตรงกับ Active Company เสมอเมื่อสร้างคอร์สใหม่หรือสลับบริษัทที่ Sidebar/Navbar
  useEffect(() => {
    const normalizedActive = normalizeCompanyCode(activeCompany);
    if (!normalizedActive) return;
    setEditor((prev) => {
      if (!prev) return prev;
      if (!prev.id || (!prev.company && !prev.companyCode && !prev.companyId)) {
        const currentComp = normalizeCompanyCode(
          prev.company || prev.companyCode || prev.companyId,
        );
        const currentCompId = normalizeCompanyCode(prev.companyId);
        const currentCompCode = normalizeCompanyCode(prev.companyCode);
        if (
          currentComp === normalizedActive &&
          currentCompId === normalizedActive &&
          currentCompCode === normalizedActive
        ) {
          return prev;
        }
        return {
          ...prev,
          company: normalizedActive as Company,
          companyId: normalizedActive,
          companyCode: normalizedActive,
        };
      }
      return prev;
    });
  }, [activeCompany, editor.id, setEditor]);

  // อัปเดตชุดข้อสอบพร้อมซิงก์ข้อแรกเข้า editor.quiz เสมอ
  const updateQuizList = (newQuizzes: Quiz[]) => {
    const validList =
      newQuizzes.length > 0
        ? newQuizzes
        : [{ question: "", options: ["", "", "", ""], answer: 0 }];
    setEditor((prev) =>
      prev
        ? {
            ...prev,
            quiz: validList[0],
            quizzes: validList,
          }
        : prev,
    );
  };

  // ดาวน์โหลดไฟล์ตัวอย่างข้อสอบ Excel (quiz-template.xlsx)
  const handleDownloadQuizTemplate = () => {
    const sampleRows = [
      {
        question: "ข้อใดคือแนวทางปฏิบัติที่ถูกต้องด้านความปลอดภัยในการทำงาน?",
        optionA: "สวมใส่อุปกรณ์ป้องกันส่วนบุคคล (PPE) ให้ครบถ้วนก่อนปฏิบัติงาน",
        optionB: "ข้ามขั้นตอนการตรวจสอบเครื่องจักรเพื่อประหยัดเวลา",
        optionC: "ใช้งานอุปกรณ์ที่ชำรุดต่อไปโดยไม่แจ้งหัวหน้างาน",
        optionD: "ไม่จำเป็นต้องอ่านคู่มือความปลอดภัยก่อนเริ่มงาน",
        answer: "A",
      },
      {
        question:
          "หากพบเหตุการณ์ผิดปกติหรือความเสี่ยงในพื้นที่ปฏิบัติงาน ควรดำเนินการอย่างไรเป็นอันดับแรก?",
        optionA: "เพิกเฉยและทำงานต่อไปตามปกติ",
        optionB: "แจ้งหัวหน้างานหรือเจ้าหน้าที่ความปลอดภัย (จป.) ทันที",
        optionC: "รอจนกว่าจะสิ้นสุดวันทำงานแล้วค่อยรายงาน",
        optionD: "แก้ไขด้วยตนเองแม้ไม่มีความรู้เฉพาะทาง",
        answer: "B",
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(sampleRows, {
      header: [
        "question",
        "optionA",
        "optionB",
        "optionC",
        "optionD",
        "answer",
      ],
    });
    worksheet["!cols"] = [
      { wch: 52 },
      { wch: 42 },
      { wch: 42 },
      { wch: 42 },
      { wch: 42 },
      { wch: 12 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "QuizTemplate");
    XLSX.writeFile(workbook, "quiz-template.xlsx");
  };

  // ประมวลผลไฟล์ข้อสอบ (.xlsx, .xls, .csv) และอัปเดต State ชุดข้อสอบ
  const processQuizFile = (file: File) => {
    const lowerName = file.name.toLowerCase();
    const isSupported =
      lowerName.endsWith(".xlsx") ||
      lowerName.endsWith(".xls") ||
      lowerName.endsWith(".csv");

    if (!isSupported) {
      setQuizImportFeedback({
        type: "error",
        message: "รองรับเฉพาะไฟล์นามสกุล .xlsx, .xls หรือ .csv เท่านั้น",
      });
      return;
    }

    const normalizeHeader = (key: string) =>
      key
        .replace(/^\uFEFF/, "")
        .trim()
        .toLowerCase()
        .replace(/[\s_.-]+/g, "");

    const pickCell = (
      normalizedRow: Record<string, string>,
      candidates: string[],
    ): string => {
      for (const candidate of candidates) {
        if (candidate in normalizedRow && normalizedRow[candidate]) {
          return normalizedRow[candidate];
        }
      }
      return "";
    };

    const parseAnswerIndex = (rawAnswer: string, options: string[]): number => {
      const cleaned = rawAnswer.trim();
      if (!cleaned) return 0;

      const upper = cleaned.toUpperCase();
      const letterMatch = upper.match(
        /^(?:OPTION\s*|CHOICE\s*|ตัวเลือก\s*|ข้อ\s*)?([A-F])$/,
      );
      if (letterMatch) {
        const idx = letterMatch[1].charCodeAt(0) - 65;
        return idx >= 0 && idx < options.length ? idx : 0;
      }

      const thaiChoices = ["ก", "ข", "ค", "ง", "จ", "ฉ"];
      const thaiIdx = thaiChoices.indexOf(
        cleaned.replace(/^(?:ข้อ|ตัวเลือก)\s*/, ""),
      );
      if (thaiIdx >= 0 && thaiIdx < options.length) {
        return thaiIdx;
      }

      const numMatch = cleaned.match(
        /^(?:ข้อ|ตัวเลือก|ตัวเลือกที่|OPTION|CHOICE)?\s*([1-6])$/i,
      );
      if (numMatch) {
        const idx = Number(numMatch[1]) - 1;
        return idx >= 0 && idx < options.length ? idx : 0;
      }

      const exactIdx = options.findIndex(
        (opt) => opt.trim().toLowerCase() === cleaned.toLowerCase(),
      );
      if (exactIdx >= 0) return exactIdx;

      return 0;
    };

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const buffer = event.target?.result;
        if (!(buffer instanceof ArrayBuffer)) {
          throw new Error("ไม่สามารถอ่านข้อมูลจากไฟล์ได้");
        }

        let workbook: XLSX.WorkBook;
        if (lowerName.endsWith(".csv")) {
          let csvText = "";
          try {
            csvText = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
          } catch {
            csvText = new TextDecoder("windows-874").decode(buffer);
          }
          workbook = XLSX.read(csvText, { type: "string" });
        } else {
          workbook = XLSX.read(new Uint8Array(buffer), { type: "array" });
        }

        const firstSheetName = workbook.SheetNames[0];
        if (!firstSheetName) {
          throw new Error("ไม่พบชีตข้อมูลในไฟล์ที่เลือก");
        }

        const worksheet = workbook.Sheets[firstSheetName];
        const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
          worksheet,
          { defval: "" },
        );

        const importedQuizzes: Quiz[] = [];

        for (const rawRow of rawRows) {
          const normalizedRow: Record<string, string> = {};
          for (const [k, v] of Object.entries(rawRow)) {
            const normKey = normalizeHeader(k);
            if (normKey) {
              normalizedRow[normKey] = String(v ?? "").trim();
            }
          }

          const question = pickCell(normalizedRow, [
            "question",
            "q",
            "คำถาม",
            "โจทย์",
            "โจทย์คำถาม",
            "ข้อคำถาม",
          ]);
          if (!question) continue;

          const optA = pickCell(normalizedRow, [
            "optiona",
            "option1",
            "choicea",
            "choice1",
            "a",
            "ตัวเลือกa",
            "ตัวเลือก1",
            "ตัวเลือกที่1",
            "ตัวเลือกก",
            "ก",
          ]);
          const optB = pickCell(normalizedRow, [
            "optionb",
            "option2",
            "choiceb",
            "choice2",
            "b",
            "ตัวเลือกb",
            "ตัวเลือก2",
            "ตัวเลือกที่2",
            "ตัวเลือกข",
            "ข",
          ]);
          const optC = pickCell(normalizedRow, [
            "optionc",
            "option3",
            "choicec",
            "choice3",
            "c",
            "ตัวเลือกc",
            "ตัวเลือก3",
            "ตัวเลือกที่3",
            "ตัวเลือกค",
            "ค",
          ]);
          const optD = pickCell(normalizedRow, [
            "optiond",
            "option4",
            "choiced",
            "choice4",
            "d",
            "ตัวเลือกd",
            "ตัวเลือก4",
            "ตัวเลือกที่4",
            "ตัวเลือกง",
            "ง",
          ]);

          const rawOptions = [optA, optB, optC, optD].map((opt) =>
            opt.trim().slice(0, 300),
          );
          while (rawOptions.length > 2 && !rawOptions[rawOptions.length - 1]) {
            rawOptions.pop();
          }

          const rawAnswer = pickCell(normalizedRow, [
            "answer",
            "ans",
            "correct",
            "correctanswer",
            "key",
            "เฉลย",
            "คำตอบ",
            "คำตอบที่ถูกต้อง",
            "ข้อที่ถูก",
            "เฉลยที่ถูกต้อง",
          ]);

          const rawAnswerIdx = parseAnswerIndex(rawAnswer, rawOptions);
          const nonEmptyEntries = rawOptions
            .map((text, origIdx) => ({ text, origIdx }))
            .filter((entry) => Boolean(entry.text));
          const options =
            nonEmptyEntries.length >= 2
              ? nonEmptyEntries.map((entry) => entry.text)
              : rawOptions;
          const answer =
            nonEmptyEntries.length >= 2
              ? Math.max(
                  0,
                  nonEmptyEntries.findIndex(
                    (entry) => entry.origIdx === rawAnswerIdx,
                  ),
                )
              : Math.min(
                  Math.max(0, rawAnswerIdx),
                  Math.max(0, options.length - 1),
                );

          importedQuizzes.push({
            question: question.trim().slice(0, 500),
            options,
            answer,
          });
        }

        if (importedQuizzes.length === 0) {
          setQuizImportFeedback({
            type: "error",
            message:
              "ไม่พบข้อมูลข้อสอบในไฟล์ กรุณาตรวจสอบหัวตาราง (question, optionA-D, answer หรือ คำถาม, ตัวเลือก A-D, เฉลย)",
          });
          return;
        }

        const isSingleEmptyQuiz =
          quizList.length === 1 &&
          !quizList[0].question.trim() &&
          quizList[0].options.every((opt) => !opt.trim());

        const nextTotal = isSingleEmptyQuiz
          ? importedQuizzes.length
          : quizList.length + importedQuizzes.length;

        setEditor((prev) => {
          if (!prev) return prev;
          const prevList =
            prev.quizzes && prev.quizzes.length > 0
              ? prev.quizzes
              : [prev.quiz];
          const prevSingleEmpty =
            prevList.length === 1 &&
            !prevList[0].question.trim() &&
            prevList[0].options.every((opt) => !opt.trim());
          const merged = prevSingleEmpty
            ? importedQuizzes
            : [...prevList, ...importedQuizzes];

          return {
            ...prev,
            quiz: merged[0],
            quizzes: merged,
          };
        });

        setSelectedQuizIdx(0);
        setStepValidationMsg(null);
        setQuizImportFeedback({
          type: "success",
          message: `นำเข้าข้อสอบสำเร็จ ${importedQuizzes.length} ข้อ (รวมทั้งหมด ${nextTotal} ข้อ)`,
        });
      } catch (err) {
        setQuizImportFeedback({
          type: "error",
          message:
            err instanceof Error
              ? err.message
              : "ไม่สามารถอ่านไฟล์ข้อสอบได้ กรุณาตรวจสอบรูปแบบไฟล์",
        });
      }
    };

    reader.onerror = () => {
      setQuizImportFeedback({
        type: "error",
        message: "เกิดข้อผิดพลาดในการอ่านไฟล์ กรุณาลองใหม่อีกครั้ง",
      });
    };

    reader.readAsArrayBuffer(file);
  };

  // Handler เมื่อเลือกไฟล์ข้อสอบจาก <input type="file" />
  const handleImportQuizFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    processQuizFile(file);
  };

  // อัปโหลดไฟล์ PDF สำหรับบทเรียน
  const handleSinglePdfUpload = async (index: number, file: File) => {
    const isPdf =
      file.name.toLowerCase().endsWith(".pdf") &&
      (!file.type || file.type === "application/pdf");
    if (!isPdf) {
      setPdfUploadErrors((prev) => ({
        ...prev,
        [index]: "รองรับเฉพาะไฟล์เอกสารนามสกุล .pdf เท่านั้น",
      }));
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setPdfUploadErrors((prev) => ({
        ...prev,
        [index]: "ขนาดไฟล์ PDF ต้องไม่เกิน 20MB กรุณาบีบอัดไฟล์ก่อนอัปโหลด",
      }));
      return;
    }

    setUploadingPdfIndex(index);
    setPdfUploadErrors((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });

    try {
      const formData = new FormData();
      formData.append("pdf", file);
      const token =
        typeof window !== "undefined"
          ? window.localStorage.getItem("aag_auth_token") || ""
          : "";
      const res = await fetch("/api/admin/upload-pdf", {
        method: "POST",
        credentials: "same-origin",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "อัปโหลดไฟล์ PDF ไม่สำเร็จ");
      }

      const rawBaseName = file.name.replace(/\.pdf$/i, "").trim();
      setEditor((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          lessons: prev.lessons.map((x, j) => {
            if (j !== index) return x;
            return {
              ...x,
              type: "pdf" as const,
              title: x.title.trim()
                ? x.title
                : rawBaseName || `เอกสารบทที่ ${index + 1}`,
              content: x.content.trim()
                ? x.content
                : "ศึกษาเนื้อหาจากเอกสารประกอบการเรียน PDF ให้ครบถ้วน แล้วกดทำเครื่องหมายว่าอ่านจบแล้วเพื่อบันทึกความคืบหน้า",
              minutes: x.minutes > 0 ? x.minutes : 5,
              pdfUrl: data.url,
              fileName: data.fileName || file.name,
              fileSize: data.fileSize || file.size,
              videoUrl: "",
              videoDurationSeconds: undefined,
            };
          }),
        };
      });
    } catch (err) {
      setPdfUploadErrors((prev) => ({
        ...prev,
        [index]:
          err instanceof Error ? err.message : "อัปโหลดไฟล์ PDF ไม่สำเร็จ",
      }));
    } finally {
      setUploadingPdfIndex(null);
    }
  };

  const effectiveCompany =
    normalizeCompanyCode(editor.company || editor.companyId || activeCompany) ||
    normalizeCompanyCode(activeCompany);

  const activeCompanyRecord = dynamicCompanies.find(
    (c) => normalizeCompanyCode(c.id) === effectiveCompany,
  );
  const companyHasDefaultSignatory = Boolean(
    activeCompanyRecord?.certificateSignatoryName?.trim() ||
      activeCompanyRecord?.certificateSignatoryTitle?.trim() ||
      activeCompanyRecord?.certificateSignatureUrl?.trim(),
  );

  const handleToggleSignatory = (nextEnabled: boolean) => {
    setSignatureError(null);
    if (nextEnabled) {
      setIsSignatoryExpanded(true);
      setEditor((prev) => {
        if (!prev) return prev;
        const alreadyFilled = Boolean(
          prev.certificateSignatoryName?.trim() ||
            prev.certificateSignatoryTitle?.trim() ||
            prev.certificateSignatureUrl?.trim(),
        );
        if (!alreadyFilled && companyHasDefaultSignatory && activeCompanyRecord) {
          return {
            ...prev,
            includeCertificateSignatory: true,
            certificateSignatoryName:
              activeCompanyRecord.certificateSignatoryName?.trim() || "",
            certificateSignatoryTitle:
              activeCompanyRecord.certificateSignatoryTitle?.trim() || "",
            certificateSignatureUrl:
              activeCompanyRecord.certificateSignatureUrl?.trim() || "",
          };
        }
        return {
          ...prev,
          includeCertificateSignatory: true,
        };
      });
    } else {
      setIsSignatoryExpanded(false);
      setEditor((prev) =>
        prev
          ? {
              ...prev,
              includeCertificateSignatory: false,
            }
          : prev,
      );
    }
  };

  const handleUploadSignatureFile = async (file: File) => {
    setSignatureError(null);
    const validExt = /\.(png|jpg|jpeg|webp)$/i.test(file.name);
    const validMime =
      !file.type ||
      ["image/png", "image/jpeg", "image/jpg", "image/webp"].includes(
        file.type.toLowerCase(),
      );
    if (!validExt || !validMime) {
      setSignatureError(
        "รองรับเฉพาะไฟล์รูปภาพ .png, .jpg, .jpeg และ .webp เท่านั้น",
      );
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setSignatureError("ขนาดไฟล์รูปลายเซ็นต้องไม่เกิน 2MB");
      return;
    }

    setUploadingSignature(true);
    try {
      const formData = new FormData();
      formData.append("signature", file);
      const currentSig = editor.certificateSignatureUrl?.trim() || "";
      const companyDefaultSig =
        activeCompanyRecord?.certificateSignatureUrl?.trim() || "";
      // ลบไฟล์เดิมเฉพาะกรณีไม่ใช่ไฟล์ลายเซ็นเริ่มต้นที่แชร์อยู่ระดับบริษัท
      if (currentSig && currentSig !== companyDefaultSig) {
        formData.append("previousUrl", currentSig);
      }

      const token =
        typeof window !== "undefined"
          ? window.localStorage.getItem("aag_auth_token") || ""
          : "";
      const res = await fetch("/api/uploads/signature", {
        method: "POST",
        credentials: "same-origin",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.url) {
        throw new Error(data.error || "อัปโหลดรูปลายเซ็นไม่สำเร็จ");
      }

      setEditor((prev) =>
        prev
          ? {
              ...prev,
              includeCertificateSignatory: true,
              certificateSignatureUrl: String(data.url),
            }
          : prev,
      );
    } catch (err) {
      setSignatureError(
        err instanceof Error ? err.message : "อัปโหลดรูปลายเซ็นไม่สำเร็จ",
      );
    } finally {
      setUploadingSignature(false);
    }
  };

  const handleRemoveSignature = async () => {
    const currentSig = editor.certificateSignatureUrl?.trim() || "";
    if (!currentSig || deletingSignature) return;
    setSignatureError(null);
    setDeletingSignature(true);
    try {
      const companyDefaultSig =
        activeCompanyRecord?.certificateSignatureUrl?.trim() || "";
      if (
        currentSig.startsWith("/api/signatures/") &&
        currentSig !== companyDefaultSig
      ) {
        const token =
          typeof window !== "undefined"
            ? window.localStorage.getItem("aag_auth_token") || ""
            : "";
        await fetch("/api/uploads/signature", {
          method: "DELETE",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ url: currentSig }),
        }).catch(() => {});
      }
      setEditor((prev) =>
        prev ? { ...prev, certificateSignatureUrl: "" } : prev,
      );
      if (signatureFileInputRef.current) {
        signatureFileInputRef.current.value = "";
      }
    } finally {
      setDeletingSignature(false);
    }
  };

  // ดึงรายชื่อหมวดหมู่ทั้งหมดจาก API (/api/categories) มารวมกับหมวดหมู่พื้นฐาน
  useEffect(() => {
    let cancelled = false;
    const queryUrl = effectiveCompany
      ? `/api/categories?company=${encodeURIComponent(effectiveCompany)}`
      : "/api/categories";

    fetch(queryUrl, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.ok) return;
        const names: string[] = Array.isArray(data.names)
          ? data.names.map(String)
          : Array.isArray(data.categories)
            ? data.categories.map((c: any) => String(c?.name || "")).filter(Boolean)
            : [];
        if (names.length > 0) {
          setDynamicCategories(
            Array.from(new Set([...COURSE_CATEGORIES.slice(1), ...names])),
          );
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [effectiveCompany]);

  const categorySelectOptions = Array.from(
    new Set([
      ...COURSE_CATEGORIES.slice(1),
      ...dynamicCategories,
      ...(editor.category && editor.category.trim() && editor.category !== "ทั้งหมด"
        ? [editor.category.trim()]
        : []),
    ]),
  );

  // เพิ่มหมวดหมู่ใหม่แบบ Inline ผ่าน POST /api/categories แล้วเลือกหมวดนั้นทันที
  const handleCreateCategory = async () => {
    const trimmed = newCategoryName.trim().replace(/\s+/g, " ");
    if (trimmed.length < 2) {
      setCategoryError("กรุณาระบุชื่อหมวดหมู่อย่างน้อย 2 ตัวอักษร");
      return;
    }
    setCreatingCategory(true);
    setCategoryError(null);
    try {
      const token =
        typeof window !== "undefined"
          ? window.localStorage.getItem("aag_auth_token") || ""
          : "";
      const res = await fetch("/api/categories", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name: trimmed,
          companyCode: effectiveCompany || "ALL",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "ไม่สามารถเพิ่มหมวดหมู่ได้");
      }
      const createdName = String(data?.category?.name || trimmed).trim();
      setDynamicCategories((prev) =>
        Array.from(new Set([...prev, createdName])),
      );
      setEditor((prev) => (prev ? { ...prev, category: createdName } : prev));
      setNewCategoryName("");
      setIsAddingCategory(false);
    } catch (err) {
      setCategoryError(
        err instanceof Error ? err.message : "ไม่สามารถเพิ่มหมวดหมู่ได้",
      );
    } finally {
      setCreatingCategory(false);
    }
  };

  // รวมรายการบริษัททั้งหมดแบบไดนามิก (รองรับทั้งบริษัทตั้งต้นและบริษัทที่สร้างใหม่ เช่น CD-USA)
  const companySelectOptions = (() => {
    const map = new Map<string, string>();
    for (const c of dynamicCompanies) {
      const code = normalizeCompanyCode(c.id);
      if (!code) continue;
      const label =
        c.name && c.name.toUpperCase() !== code
          ? `${code} (${c.name})`
          : code;
      map.set(code, label);
    }
    for (const compId of companies) {
      const code = normalizeCompanyCode(compId);
      if (!code || map.has(code)) continue;
      const info = COMPANIES_INFO[code as keyof typeof COMPANIES_INFO];
      map.set(code, info?.name ? `${code} (${info.name})` : code);
    }
    if (effectiveCompany && !map.has(effectiveCompany)) {
      const label =
        companyInfo?.name && companyInfo.name.toUpperCase() !== effectiveCompany
          ? `${effectiveCompany} (${companyInfo.name})`
          : effectiveCompany;
      map.set(effectiveCompany, label);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  })();

  const companySpecificPresets = PRESET_COVERS.filter(
    (p) => normalizeCompanyCode(p.company) === effectiveCompany,
  );
  const filteredPresets =
    coverFilter === "all" || companySpecificPresets.length === 0
      ? PRESET_COVERS
      : companySpecificPresets;

  const currentCoverUrl =
    editor.thumbnail && editor.thumbnail.trim().length > 0
      ? editor.thumbnail.trim()
      : getCourseCoverImage(editor as any);

  const totalMinutes = editor.lessons.reduce(
    (sum, l) => sum + (Number(l.minutes) || 0),
    0,
  );

  const handleDropZoneDragOver = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy || uploadingIndex !== null) return;
    setIsDraggingFiles(true);
  };

  const handleDropZoneDragLeave = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFiles(false);
  };

  const handleDropZoneDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFiles(false);
    if (busy || uploadingIndex !== null) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleBatchVideoUpload(e.dataTransfer.files);
    }
  };

  const handleLessonDrop = (targetIndex: number) => {
    if (
      draggedLessonIdx === null ||
      draggedLessonIdx === targetIndex ||
      draggedLessonIdx < 0 ||
      draggedLessonIdx >= editor.lessons.length
    ) {
      setDraggedLessonIdx(null);
      setDragOverLessonIdx(null);
      return;
    }
    const reordered = [...editor.lessons];
    const [moved] = reordered.splice(draggedLessonIdx, 1);
    reordered.splice(targetIndex, 0, moved);
    setEditor({
      ...editor,
      lessons: reordered,
    });
    setSelectedLessonIdx(targetIndex);
    setDraggedLessonIdx(null);
    setDragOverLessonIdx(null);
  };

  const scrollValidationIntoView = () => {
    if (formTopRef.current) {
      formTopRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // ตรวจสอบความครบถ้วนของข้อมูลทั้ง 3 แท็บด้วย JavaScript (แทน HTML5 required ที่ซ่อนข้ามแท็บ) และแสดง Error จริงจาก API
  const handleFormSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setStepValidationMsg(null);

    if (!editor.title || editor.title.trim().length < 3) {
      setActiveStep("info");
      setStepValidationMsg(
        "กรุณากรอกชื่อคอร์สเรียนในแท็บ 1 (อย่างน้อย 3 ตัวอักษร)",
      );
      scrollValidationIntoView();
      return;
    }
    if (!editor.description || !editor.description.trim()) {
      setActiveStep("info");
      setStepValidationMsg("กรุณากรอกคำอธิบายหลักสูตรในแท็บ 1");
      scrollValidationIntoView();
      return;
    }
    if (!editor.instructor || !editor.instructor.trim()) {
      setActiveStep("info");
      setStepValidationMsg("กรุณาระบุชื่อผู้สอนหรือแผนกที่รับผิดชอบในแท็บ 1");
      scrollValidationIntoView();
      return;
    }
    if (!effectiveCompany) {
      setActiveStep("info");
      setStepValidationMsg("กรุณาเลือกบริษัทเจ้าของคอร์สในแท็บ 1");
      scrollValidationIntoView();
      return;
    }

    if (!editor.lessons || editor.lessons.length === 0) {
      setActiveStep("lessons");
      setStepValidationMsg("กรุณาเพิ่มบทเรียนอย่างน้อย 1 บทในแท็บ 2");
      scrollValidationIntoView();
      return;
    }

    for (let i = 0; i < editor.lessons.length; i++) {
      const les = editor.lessons[i];
      if (!les.title || !les.title.trim() || !les.content || !les.content.trim()) {
        setActiveStep("lessons");
        setSelectedLessonIdx(i);
        setStepValidationMsg(
          `กรุณากรอกชื่อบทเรียนและเนื้อหาสรุปในบทเรียนที่ ${i + 1} ให้ครบถ้วน (แท็บ 2)`,
        );
        scrollValidationIntoView();
        return;
      }
      const mins = Number(les.minutes);
      if (!Number.isFinite(mins) || mins < 1 || mins > 600) {
        setActiveStep("lessons");
        setSelectedLessonIdx(i);
        setStepValidationMsg(
          `กรุณาระบุระยะเวลาในบทเรียนที่ ${i + 1} ระหว่าง 1–600 นาที (แท็บ 2)`,
        );
        scrollValidationIntoView();
        return;
      }
      if ((les.type || "video") === "pdf" && (!les.pdfUrl || !les.pdfUrl.trim())) {
        setActiveStep("lessons");
        setSelectedLessonIdx(i);
        setStepValidationMsg(
          `กรุณาอัปโหลดไฟล์ PDF หรือระบุลิงก์เอกสารในบทเรียนที่ ${i + 1} (แท็บ 2)`,
        );
        scrollValidationIntoView();
        return;
      }
    }

    if (editor.passingScore !== undefined && editor.passingScore !== null) {
      const ps = Number(editor.passingScore);
      if (!Number.isFinite(ps) || ps < 1 || ps > 100) {
        setActiveStep("quiz");
        setStepValidationMsg(
          "กรุณาระบุเกณฑ์คะแนนสอบผ่านระหว่าง 1 ถึง 100% (แท็บ 3)",
        );
        scrollValidationIntoView();
        return;
      }
    }

    for (let i = 0; i < quizList.length; i++) {
      const qItem = quizList[i];
      if (
        !qItem.question.trim() ||
        qItem.options.length < 2 ||
        qItem.options.some((opt) => !opt.trim())
      ) {
        setActiveStep("quiz");
        setSelectedQuizIdx(i);
        setStepValidationMsg(
          `กรุณากรอกคำถามและตัวเลือกของแบบทดสอบข้อที่ ${i + 1} ให้ครบถ้วนในแท็บ 3 (หรือกดปุ่ม 'ใส่ชุดคำถามตัวอย่าง' / 'นำเข้า Excel/CSV')`,
        );
        scrollValidationIntoView();
        return;
      }
      if (qItem.question.length > 500) {
        setActiveStep("quiz");
        setSelectedQuizIdx(i);
        setStepValidationMsg(
          `โจทย์คำถามข้อที่ ${i + 1} ยาวเกิน 500 ตัวอักษร กรุณาย่อข้อความ (แท็บ 3)`,
        );
        scrollValidationIntoView();
        return;
      }
      if (qItem.options.some((opt) => opt.length > 300)) {
        setActiveStep("quiz");
        setSelectedQuizIdx(i);
        setStepValidationMsg(
          `ตัวเลือกในคำถามข้อที่ ${i + 1} ยาวเกิน 300 ตัวอักษร กรุณาย่อข้อความ (แท็บ 3)`,
        );
        scrollValidationIntoView();
        return;
      }
    }

    try {
      await saveCourse(e);
    } catch (err) {
      const apiMsg =
        err instanceof Error
          ? err.message
          : "ไม่สามารถบันทึกคอร์สเรียนได้ กรุณาตรวจสอบข้อมูลอีกครั้ง";
      setStepValidationMsg(apiMsg);
      scrollValidationIntoView();
    }
  };

  return (
    <form
      ref={formTopRef}
      onSubmit={handleFormSubmit}
      noValidate
      className="bg-slate-50/70 rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden"
    >
      {/* =================================================================
          1. Sticky Top Header + Segmented 3-Step Bar
         ================================================================= */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-gray-100 px-4 sm:px-6 py-3.5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        {/* ซ้าย: ชื่อหน้าและปุ่มย้อนกลับ */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setEditor(null)}
            className="w-9 h-9 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 hover:text-gray-900 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            title="ย้อนกลับไปหน้ารายการหลักสูตร"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-gray-900 tracking-tight m-0 truncate">
                {editor.id ? "แก้ไขหลักสูตร" : "สร้างคอร์สใหม่"}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70 shrink-0">
                {effectiveCompany}
              </span>
            </div>
            <p
              className="m-0 text-xs text-gray-500 truncate"
              style={{ lineHeight: 1.35 }}
            >
              สลับขั้นตอนด้านล่างเพื่อตั้งค่าข้อมูลคอร์ส บทเรียน และแบบทดสอบได้ทันที
            </p>
          </div>
        </div>

        {/* กลาง: Segmented Step Bar (3 ขั้นตอน) */}
        <div className="flex items-center bg-gray-100/90 p-1 rounded-xl border border-gray-200/60 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveStep("info");
              setStepValidationMsg(null);
            }}
            className={`px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
              activeStep === "info"
                ? "bg-emerald-700 text-white shadow-xs"
                : "bg-transparent text-gray-600 hover:bg-gray-200/60 hover:text-gray-900"
            }`}
          >
            <BookOpen size={13} />
            <span>1. ข้อมูลคอร์ส & หน้าปก</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveStep("lessons");
              setStepValidationMsg(null);
            }}
            className={`px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
              activeStep === "lessons"
                ? "bg-emerald-700 text-white shadow-xs"
                : "bg-transparent text-gray-600 hover:bg-gray-200/60 hover:text-gray-900"
            }`}
          >
            <Layers size={13} />
            <span>2. บทเรียน ({editor.lessons.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveStep("quiz");
              setStepValidationMsg(null);
            }}
            className={`px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
              activeStep === "quiz"
                ? "bg-emerald-700 text-white shadow-xs"
                : "bg-transparent text-gray-600 hover:bg-gray-200/60 hover:text-gray-900"
            }`}
          >
            <HelpCircle size={13} />
            <span>3. แบบทดสอบ ({quizList.length})</span>
          </button>
        </div>

        {/* ขวา: ปุ่มเติมข้อมูลตัวอย่าง, ยกเลิก, บันทึกคอร์ส */}
        <div className="flex items-center justify-end gap-2 shrink-0">
          {!editor.id && (
            <button
              type="button"
              onClick={() => {
                autoFillCourseTemplate();
                setStepValidationMsg(null);
              }}
              className="bg-transparent text-xs font-semibold text-emerald-700 hover:bg-emerald-50 px-3 py-2 rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="เติมข้อมูลตัวอย่างอัตโนมัติ"
            >
              <Wand2 size={14} />
              <span>เติมข้อมูลตัวอย่าง</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setEditor(null)}
            className="bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            ยกเลิก
          </button>

          <button
            type="submit"
            disabled={busy || uploadingIndex !== null || uploadingPdfIndex !== null}
            className="bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Save size={14} />
            <span>
              {busy
                ? "กำลังบันทึก…"
                : uploadingIndex !== null || uploadingPdfIndex !== null
                  ? uploadStatus || "กำลังอัปโหลดไฟล์…"
                  : "บันทึกคอร์ส"}
            </span>
          </button>
        </div>
      </div>

      {/* แถบแจ้งเตือน Validation กรณีกรอกข้อมูลไม่ครบ */}
      {stepValidationMsg && (
        <div className="mx-4 sm:mx-6 mt-4 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center justify-between gap-2">
          <span>{stepValidationMsg}</span>
          <button
            type="button"
            onClick={() => setStepValidationMsg(null)}
            className="bg-transparent text-amber-600 hover:text-amber-900 p-1 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* =================================================================
          2. พื้นที่เนื้อหาแต่ละขั้นตอน (Workspace Content)
         ================================================================= */}
      <div className="p-4 sm:p-6">
        {/* ---------------------------------------------------------------
            แท็บที่ 1: ข้อมูลคอร์ส & หน้าปก (Layout 2 คอลัมน์ 60/40)
           --------------------------------------------------------------- */}
        {activeStep === "info" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* ฝั่งซ้าย (lg:col-span-7) — ฟอร์มข้อมูลกะทัดรัด */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-100 shadow-xs p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-gray-900 m-0">
                    ข้อมูลทั่วไปของหลักสูตร
                  </h3>
                  <p
                    className="m-0 text-xs text-gray-500 mt-0.5"
                    style={{ lineHeight: 1.4 }}
                  >
                    กำหนดชื่อคอร์ส คำอธิบาย หมวดหมู่ และสิทธิ์การเข้าเรียน
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                  ขั้นตอนที่ 1 / 3
                </span>
              </div>

              {/* ชื่อคอร์ส */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  ชื่อคอร์สเรียน <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  minLength={3}
                  maxLength={150}
                  placeholder="เช่น มาตรฐานความปลอดภัยและวัฒนธรรมองค์กร AGE Group"
                  value={editor.title}
                  onChange={(e) =>
                    setEditor({ ...editor, title: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15 transition-all"
                />
              </div>

              {/* คำอธิบาย */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  คำอธิบายหลักสูตร <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  placeholder="อธิบายวัตถุประสงค์และสิ่งที่ผู้เรียนจะได้รับจากหลักสูตรนี้..."
                  value={editor.description}
                  onChange={(e) =>
                    setEditor({ ...editor, description: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15 transition-all resize-none"
                />
              </div>

              {/* กลุ่ม Dropdown & Input 2 คอลัมน์ */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-bold text-gray-700 m-0">
                      หมวดหมู่หลักสูตร
                    </label>
                    {!isAddingCategory && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingCategory(true);
                          setCategoryError(null);
                          setNewCategoryName("");
                        }}
                        className="bg-transparent text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 px-2 py-0.5 rounded-lg inline-flex items-center gap-0.5 transition-colors cursor-pointer"
                      >
                        <Plus size={12} />
                        <span>เพิ่มหมวดหมู่</span>
                      </button>
                    )}
                  </div>

                  {isAddingCategory ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newCategoryName}
                          maxLength={60}
                          autoFocus
                          placeholder="ชื่อหมวดหมู่ใหม่ เช่น การขาย, ERP..."
                          onChange={(e) => {
                            setNewCategoryName(e.target.value);
                            if (categoryError) setCategoryError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleCreateCategory();
                            } else if (e.key === "Escape") {
                              setIsAddingCategory(false);
                              setCategoryError(null);
                            }
                          }}
                          className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-emerald-400 bg-white text-xs sm:text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                        />
                        <button
                          type="button"
                          disabled={creatingCategory}
                          onClick={() => void handleCreateCategory()}
                          className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shrink-0 transition-colors cursor-pointer"
                        >
                          {creatingCategory ? "..." : "เพิ่ม"}
                        </button>
                        <button
                          type="button"
                          disabled={creatingCategory}
                          onClick={() => {
                            setIsAddingCategory(false);
                            setNewCategoryName("");
                            setCategoryError(null);
                          }}
                          className="px-2.5 py-2 rounded-xl bg-white border border-gray-200 ring-1 ring-inset ring-gray-200 hover:bg-gray-50 text-gray-600 text-xs font-medium shrink-0 transition-colors cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                      </div>
                      {categoryError && (
                        <p className="m-0 text-[11px] font-medium text-rose-600">
                          {categoryError}
                        </p>
                      )}
                    </div>
                  ) : (
                    <select
                      value={editor.category}
                      onChange={(e) =>
                        setEditor({ ...editor, category: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-800 focus:outline-none focus:border-emerald-600"
                    >
                      {categorySelectOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5">
                    ผู้สอน / แผนกที่รับผิดชอบ{" "}
                    <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น ฝ่ายพัฒนาบุคลากร (HRD)"
                    value={editor.instructor}
                    onChange={(e) =>
                      setEditor({ ...editor, instructor: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-800 focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5">
                    บริษัทเจ้าของคอร์ส
                  </label>
                  <select
                    value={effectiveCompany}
                    onChange={(e) => {
                      const nextComp = normalizeCompanyCode(e.target.value);
                      setEditor({
                        ...editor,
                        company: nextComp as Company,
                        companyId: nextComp,
                        companyCode: nextComp,
                      });
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-800 focus:outline-none focus:border-emerald-600"
                  >
                    {companySelectOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5">
                    กลุ่มผู้เข้าอบรม & โทนสี
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={editor.targetRole || "all"}
                      onChange={(e) =>
                        setEditor({
                          ...editor,
                          targetRole: e.target.value as CourseTargetRole,
                        })
                      }
                      className="w-full px-2.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs text-gray-800 focus:outline-none focus:border-emerald-600"
                      title="กลุ่มผู้เข้าอบรม"
                    >
                      <option value="all">ทุกบทบาท</option>
                      <option value="employee">{ROLE_LABELS.employee}</option>
                      <option value="manager">{ROLE_LABELS.manager}</option>
                      {isAdmin && (
                        <option value="admin">{ROLE_LABELS.admin}</option>
                      )}
                    </select>

                    <select
                      value={editor.color}
                      onChange={(e) =>
                        setEditor({
                          ...editor,
                          color: e.target.value as CourseDraft["color"],
                        })
                      }
                      className="w-full px-2.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs text-gray-800 focus:outline-none focus:border-emerald-600"
                      title="โทนสีปก"
                    >
                      <option value="mint">โทนสีเขียว</option>
                      <option value="peach">โทนสีส้ม</option>
                      <option value="lavender">โทนสีม่วง</option>
                      <option value="blue">โทนสีฟ้า</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* ฝั่งขวา (lg:col-span-5) — Live Preview & Compact Cover Picker */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-100 shadow-xs p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon size={16} className="text-emerald-700 shrink-0" />
                  <h3 className="text-sm font-bold text-gray-900 m-0 truncate">
                    ตัวอย่างหน้าปกคอร์ส (Live Preview)
                  </h3>
                </div>

                {/* ปุ่มเล็กๆ มุมขวาบน: ดึงจากวิดีโอ (ถ้ามี), ใส่ URL ภาพเอง, และ ค่าเริ่มต้น */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {editor.lessons.some(
                    (l) => l.videoUrl && l.videoUrl.trim().length > 0,
                  ) &&
                    uploadCoverImage && (
                      <button
                        type="button"
                        disabled={uploadingCover}
                        onClick={async () => {
                          const targetLesson = editor.lessons.find(
                            (l) => l.videoUrl && l.videoUrl.trim().length > 0,
                          );
                          if (
                            !targetLesson ||
                            !targetLesson.videoUrl ||
                            !uploadCoverImage
                          )
                            return;
                          try {
                            setUploadingCover(true);
                            setCoverUploadError(null);
                            const { blob } = await captureVideoFrame(
                              targetLesson.videoUrl,
                              1.0,
                            );
                            const file = new File(
                              [blob],
                              `lesson-frame-${Date.now()}.jpg`,
                              { type: "image/jpeg" },
                            );
                            const res = await uploadCoverImage(file);
                            if (res.ok && res.url) {
                              setEditor({ ...editor, thumbnail: res.url });
                            }
                          } catch (err) {
                            setCoverUploadError(
                              err instanceof Error
                                ? err.message
                                : "ไม่สามารถดึงภาพจากวิดีโอบทเรียนได้",
                            );
                          } finally {
                            setUploadingCover(false);
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-gray-100 hover:bg-emerald-50 text-gray-600 hover:text-emerald-700 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                        title="ดึงภาพจากวิดีโอบทเรียนแรก"
                      >
                        <Camera size={11} />
                        <span className="hidden sm:inline">ดึงจากวิดีโอ</span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => setShowCoverUrlInput((prev) => !prev)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      showCoverUrlInput
                        ? "bg-emerald-700 text-white"
                        : "bg-gray-100 hover:bg-emerald-50 text-gray-600 hover:text-emerald-700"
                    }`}
                  >
                    <Link2 size={11} />
                    <span>ใส่ URL ภาพเอง</span>
                  </button>

                  {editor.thumbnail && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditor({ ...editor, thumbnail: undefined })
                      }
                      className="bg-transparent px-1.5 py-1 rounded-lg text-[11px] font-semibold text-gray-500 hover:text-emerald-700 hover:bg-emerald-50/70 inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <RefreshCw size={11} />
                      <span>ค่าเริ่มต้น</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Live Preview Box พร้อม Overlay ปุ่มอัปโหลดตรงกลางแบบ Glassmorphism */}
              <div className="aspect-video rounded-xl overflow-hidden shadow-sm relative group bg-slate-900 border border-gray-200/80">
                {isVideoMedia(currentCoverUrl) ? (
                  <video
                    src={currentCoverUrl}
                    autoPlay
                    muted
                    loop
                    playsInline
                    className="w-full h-full object-cover block"
                  />
                ) : (
                  <img
                    src={currentCoverUrl}
                    alt="ตัวอย่างหน้าปกคอร์ส"
                    className="w-full h-full object-cover block"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/10 pointer-events-none" />

                {/* ปุ่มอัปโหลดรูป/วิดีโอปก แบบ Glassmorphism Overlay ตรงกลางรูป */}
                {uploadCoverImage && (
                  <div className="absolute inset-0 flex items-center justify-center z-10 bg-black/25 group-hover:bg-black/40 transition-colors">
                    <label className="bg-white/90 hover:bg-emerald-600 text-gray-900 hover:text-white backdrop-blur-md px-4 py-2 rounded-xl text-xs font-semibold shadow-lg flex items-center gap-2 transition-all cursor-pointer">
                      <Upload size={14} />
                      <span>
                        {uploadingCover
                          ? "กำลังอัปโหลด..."
                          : "อัปโหลดรูป/วิดีโอปก"}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                        disabled={uploadingCover || busy}
                        style={{ display: "none" }}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file || !uploadCoverImage) return;
                          try {
                            setUploadingCover(true);
                            setCoverUploadError(null);
                            const res = await uploadCoverImage(file);
                            if (res.ok && res.url) {
                              setEditor({ ...editor, thumbnail: res.url });
                            }
                          } catch (err) {
                            setCoverUploadError(
                              err instanceof Error
                                ? err.message
                                : "อัปโหลดไฟล์ไม่สำเร็จ",
                            );
                          } finally {
                            setUploadingCover(false);
                            e.target.value = "";
                          }
                        }}
                      />
                    </label>
                  </div>
                )}

                <span className="absolute top-2.5 left-2.5 z-20 pointer-events-none px-2.5 py-0.5 rounded-full text-[9px] font-bold tracking-wider uppercase bg-slate-900/75 text-white backdrop-blur-xs border border-white/15">
                  {effectiveCompany === "ABM"
                    ? "ABM · BIOMASS ACADEMY"
                    : effectiveCompany === "AAG+"
                      ? "AGE AUTO GALLERY · ACADEMY"
                      : effectiveCompany === "AGE"
                        ? "AGE GROUP · ACADEMY"
                        : `${effectiveCompany} · ACADEMY`}
                </span>

                <div className="absolute bottom-3 left-3 right-3 z-20 pointer-events-none text-white">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600/90 text-white">
                      {editor.category || "หมวดหมู่"}
                    </span>
                    <span className="text-[10px] text-white/85">
                      • {editor.lessons.length} บทเรียน ({totalMinutes} นาที)
                    </span>
                  </div>
                  <div className="text-sm font-bold leading-snug line-clamp-1">
                    {editor.title || "ชื่อหลักสูตรของคุณจะแสดงที่นี่"}
                  </div>
                </div>
              </div>

              {/* ช่องใส่ URL รูปภาพ (ซ่อนไว้จนกว่าจะกดปุ่ม "ใส่ URL ภาพเอง" มุมขวาบน) */}
              {showCoverUrlInput && (
                <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200/80">
                  <input
                    type="text"
                    placeholder="/images/courses/your-cover.jpg หรือ https://..."
                    value={editor.thumbnail || ""}
                    onChange={(e) =>
                      setEditor({ ...editor, thumbnail: e.target.value })
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-800 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              )}

              {coverUploadError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {coverUploadError}
                </div>
              )}

              {/* แถบเลื่อนแนวนอน 1 แถว (Horizontal Thumbnail Strip) สำหรับเลือกภาพ Preset */}
              <div className="pt-1">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-gray-700">
                    คลังภาพหน้าปก ({filteredPresets.length})
                  </span>
                  <div className="inline-flex rounded-lg bg-gray-100 p-0.5 border border-gray-200/70">
                    <button
                      type="button"
                      onClick={() => setCoverFilter("company")}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                        coverFilter === "company"
                          ? "bg-white text-emerald-800 shadow-2xs"
                          : "bg-transparent text-gray-500 hover:text-gray-800"
                      }`}
                    >
                      {effectiveCompany}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoverFilter("all")}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                        coverFilter === "all"
                          ? "bg-white text-emerald-800 shadow-2xs"
                          : "bg-transparent text-gray-500 hover:text-gray-800"
                      }`}
                    >
                      ทั้งหมด ({PRESET_COVERS.length})
                    </button>
                  </div>
                </div>

                {/* Horizontal Thumbnail Strip */}
                <div className="flex gap-2 overflow-x-auto pb-1.5 [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-200 [&::-webkit-scrollbar-track]:bg-transparent">
                  {filteredPresets.map((preset) => {
                    const isSelected =
                      (editor.thumbnail && editor.thumbnail === preset.url) ||
                      (!editor.thumbnail && currentCoverUrl === preset.url);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setEditor({ ...editor, thumbnail: preset.url })
                        }
                        title={preset.name}
                        className={`relative w-24 h-16 rounded-xl overflow-hidden shrink-0 border-2 transition-all cursor-pointer group ${
                          isSelected
                            ? "border-emerald-600 ring-2 ring-emerald-500/25"
                            : "border-transparent opacity-80 hover:opacity-100 hover:border-emerald-300"
                        }`}
                      >
                        <img
                          src={preset.url}
                          alt={preset.name}
                          className="w-full h-full object-cover block group-hover:scale-105 transition-transform"
                        />
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.2 rounded bg-black/65 text-white text-[8px] font-bold">
                          {preset.company}
                        </span>
                        {isSelected && (
                          <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-2xs">
                            <Check size={10} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ---------------------------------------------------------------
            แท็บที่ 2: จัดการบทเรียน (Master-Detail 2 คอลัมน์)
           --------------------------------------------------------------- */}
        {activeStep === "lessons" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* ฝั่งซ้าย (lg:col-span-4) — สารบัญบทเรียน (Lesson List + Slim Dropzone) */}
            <div className="lg:col-span-4 bg-white rounded-2xl border border-gray-100 shadow-xs p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-gray-900 m-0">
                    สารบัญบทเรียน ({editor.lessons.length})
                  </h3>
                  <p
                    className="m-0 text-[11px] text-gray-500"
                    style={{ lineHeight: 1.35 }}
                  >
                    คลิกเลือกตอนที่ต้องการแก้ไขด้านขวา
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const newIdx = editor.lessons.length;
                    setEditor({
                      ...editor,
                      lessons: [
                        ...editor.lessons,
                        {
                          title: "",
                          content: "",
                          minutes: 10,
                          type: "video",
                          videoUrl: "",
                        },
                      ],
                    });
                    setSelectedLessonIdx(newIdx);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
                >
                  <Plus size={14} />
                  <span>เพิ่มบทเรียน</span>
                </button>
              </div>

              {/* Slim Multi-Video Dropzone */}
              <label
                onDragOver={handleDropZoneDragOver}
                onDragLeave={handleDropZoneDragLeave}
                onDrop={handleDropZoneDrop}
                className={`block px-3 py-2.5 rounded-xl border border-dashed transition-all cursor-pointer ${
                  isDraggingFiles
                    ? "border-emerald-600 bg-emerald-50"
                    : "border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50/80"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-emerald-600/10 text-emerald-700 flex items-center justify-center shrink-0">
                      <Upload size={14} />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-emerald-950 block truncate">
                        {uploadingIndex === -1
                          ? uploadStatus || "กำลังนำเข้าวิดีโอ..."
                          : "นำเข้าวิดีโอหลายไฟล์พร้อมกัน"}
                      </span>
                      <span className="text-[10px] text-emerald-700 block truncate">
                        เลือกหลายไฟล์ MP4/WebM/MOV (รองรับไฟล์ขนาดใหญ่ไม่จำกัด)
                      </span>
                    </div>
                  </div>
                  {uploadingIndex === -1 && typeof uploadProgress === "number" && (
                    <span className="text-xs font-extrabold text-emerald-800 shrink-0 tabular-nums">
                      {uploadProgress}%
                    </span>
                  )}
                </div>
                {uploadingIndex === -1 && typeof uploadProgress === "number" && (
                  <div className="mt-2 h-2 w-full rounded-full bg-emerald-200/70 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 transition-all duration-200"
                      style={{ width: `${Math.max(2, Math.min(100, uploadProgress))}%` }}
                    />
                  </div>
                )}
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                  multiple
                  disabled={busy || uploadingIndex !== null}
                  style={{ display: "none" }}
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      handleBatchVideoUpload(e.target.files);
                      e.target.value = "";
                    }
                  }}
                />
              </label>

              {/* รายการบทเรียน (Master List) */}
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-200">
                {editor.lessons.map((l, i) => {
                  const isSelected = safeLessonIdx === i;
                  const isPdf = (l.type || "video") === "pdf";
                  const hasMedia = isPdf ? Boolean(l.pdfUrl) : Boolean(l.videoUrl);

                  return (
                    <div
                      key={i}
                      onClick={() => setSelectedLessonIdx(i)}
                      onDragOver={(e) => {
                        if (draggedLessonIdx === null) return;
                        e.preventDefault();
                        setDragOverLessonIdx(i);
                      }}
                      onDragLeave={() => {
                        if (dragOverLessonIdx === i) setDragOverLessonIdx(null);
                      }}
                      onDrop={(e) => {
                        if (draggedLessonIdx === null) return;
                        e.preventDefault();
                        handleLessonDrop(i);
                      }}
                      className={`group relative p-2.5 rounded-xl border transition-all cursor-pointer flex items-center gap-2.5 ${
                        isSelected
                          ? "border-emerald-500 bg-emerald-50/60 ring-1 ring-emerald-500/20 shadow-2xs"
                          : dragOverLessonIdx === i
                            ? "border-emerald-400 bg-emerald-50/30"
                            : "border-gray-100 bg-white hover:border-emerald-200 hover:bg-gray-50/60"
                      }`}
                    >
                      <span
                        draggable
                        onDragStart={() => setDraggedLessonIdx(i)}
                        onDragEnd={() => {
                          setDraggedLessonIdx(null);
                          setDragOverLessonIdx(null);
                        }}
                        className="text-gray-300 hover:text-gray-500 cursor-grab shrink-0"
                        title="ลากเพื่อเรียงลำดับ"
                      >
                        <GripVertical size={14} />
                      </span>

                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold ${
                          isPdf
                            ? "bg-rose-50 text-rose-600 border border-rose-200/70"
                            : "bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                        }`}
                      >
                        {isPdf ? <FileText size={15} /> : <Video size={15} />}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-emerald-700 shrink-0">
                            ตอนที่ {i + 1}
                          </span>
                          {hasMedia && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                          )}
                        </div>
                        <div className="text-xs font-bold text-gray-900 truncate">
                          {l.title || "ยังไม่ได้ระบุชื่อบทเรียน"}
                        </div>
                        <div className="text-[10px] text-gray-500 flex items-center gap-1.5 mt-0.5">
                          <span>{isPdf ? "เอกสาร PDF" : "วิดีโอ"}</span>
                          <span>•</span>
                          <span>{l.minutes} นาที</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 opacity-80 group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateLesson(i);
                            setSelectedLessonIdx(i + 1);
                          }}
                          className="bg-transparent p-1.5 rounded-lg text-gray-400 hover:text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                          title="ทำซ้ำบทเรียนนี้"
                        >
                          <Copy size={13} />
                        </button>
                        {editor.lessons.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditor({
                                ...editor,
                                lessons: editor.lessons.filter(
                                  (_, j) => j !== i,
                                ),
                              });
                            }}
                            className="bg-transparent p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="ลบบทเรียนนี้"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ฝั่งขวา (lg:col-span-8) — พื้นที่แก้ไขบทเรียนที่เลือกอยู่เพียง 1 ตอน (Detail Editor) */}
            {currentLesson && (
              <div className="lg:col-span-8 bg-white rounded-2xl border border-gray-100 shadow-xs p-5 space-y-4">
                {/* ส่วนหัวของบทเรียนที่เลือก + Segmented Control เลือกประเภท วิดีโอ / PDF */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center justify-center">
                      {safeLessonIdx + 1}
                    </span>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-gray-900 m-0">
                        แก้ไขบทเรียนตอนที่ {safeLessonIdx + 1}
                      </h3>
                      <p
                        className="m-0 text-xs text-gray-500"
                        style={{ lineHeight: 1.35 }}
                      >
                        เลือกประเภทสื่อการสอน กรอกเนื้อหา และอัปโหลดไฟล์ประจำบทเรียน
                      </p>
                    </div>
                  </div>

                  {/* Segmented Control: วิดีโอ (Video) | เอกสาร (PDF) */}
                  <div className="inline-flex rounded-xl bg-gray-100 p-1 border border-gray-200/80">
                    {(
                      [
                        { id: "video", label: "วิดีโอ (Video)", icon: Video },
                        { id: "pdf", label: "เอกสาร (PDF)", icon: FileText },
                      ] as {
                        id: LessonType;
                        label: string;
                        icon: typeof Video;
                      }[]
                    ).map((tab) => {
                      const currentType: LessonType =
                        currentLesson.type === "pdf" ? "pdf" : "video";
                      const isSelected = currentType === tab.id;
                      const Icon = tab.icon;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setEditor({
                              ...editor,
                              lessons: editor.lessons.map((x, j) =>
                                j === safeLessonIdx
                                  ? {
                                      ...x,
                                      type: tab.id,
                                      ...(tab.id === "pdf"
                                        ? {
                                            videoUrl: "",
                                            videoDurationSeconds: undefined,
                                            minutes: x.minutes || 5,
                                          }
                                        : {}),
                                    }
                                  : x,
                              ),
                            });
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            isSelected
                              ? "bg-emerald-700 text-white shadow-xs"
                              : "bg-transparent text-gray-600 hover:text-emerald-700"
                          }`}
                        >
                          <Icon size={13} />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* ชื่อบทเรียน & เวลาเรียน */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                  <div className="sm:col-span-9">
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                      ชื่อบทเรียน <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={currentLesson.title}
                      placeholder={`ระบุชื่อบทเรียนตอนที่ ${safeLessonIdx + 1}...`}
                      onChange={(e) =>
                        setEditor({
                          ...editor,
                          lessons: editor.lessons.map((x, j) =>
                            j === safeLessonIdx
                              ? { ...x, title: e.target.value }
                              : x,
                          ),
                        })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                      {(currentLesson.type || "video") === "pdf"
                        ? "เวลาอ่าน (นาที)"
                        : "เวลาเรียน (นาที)"}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={600}
                      value={currentLesson.minutes}
                      onChange={(e) =>
                        setEditor({
                          ...editor,
                          lessons: editor.lessons.map((x, j) =>
                            j === safeLessonIdx
                              ? {
                                  ...x,
                                  minutes: Math.max(1, Number(e.target.value)),
                                }
                              : x,
                          ),
                        })
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>

                {/* เนื้อหาประกอบบทเรียน */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5">
                    เนื้อหาสรุป / คำอธิบายประจำบทเรียน{" "}
                    <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    value={currentLesson.content}
                    placeholder="สรุปประเด็นสำคัญหรือคำแนะนำสำหรับบทเรียนตอนนี้..."
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        lessons: editor.lessons.map((x, j) =>
                          j === safeLessonIdx
                            ? { ...x, content: e.target.value }
                            : x,
                        ),
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:border-emerald-600 resize-none"
                  />
                </div>

                {/* กล่องอัปโหลดสื่อตามประเภทที่เลือก (PDF หรือ Video) */}
                {(currentLesson.type || "video") === "pdf" ? (
                  <div className="p-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/30 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                        <FileText size={15} className="text-emerald-700" />
                        ไฟล์เอกสารบทเรียน (PDF · สูงสุด 20MB)
                      </span>
                      {currentLesson.pdfUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditor({
                              ...editor,
                              lessons: editor.lessons.map((x, j) =>
                                j === safeLessonIdx
                                  ? {
                                      ...x,
                                      pdfUrl: "",
                                      fileName: undefined,
                                      fileSize: undefined,
                                    }
                                  : x,
                              ),
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <X size={13} />
                          <span>ลบไฟล์ PDF</span>
                        </button>
                      )}
                    </div>

                    {currentLesson.pdfUrl ? (
                      <div className="p-3 bg-white rounded-xl border border-emerald-200/80 shadow-2xs flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200/80 flex items-center justify-center shrink-0">
                            <FileText size={20} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                              {currentLesson.fileName ||
                                currentLesson.pdfUrl.split("/").pop() ||
                                "เอกสารประกอบบทเรียน.pdf"}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-bold text-[10px]">
                                PDF
                              </span>
                              {currentLesson.fileSize ? (
                                <span>
                                  ขนาดไฟล์{" "}
                                  {formatFileSize(currentLesson.fileSize)}
                                </span>
                              ) : (
                                <span className="truncate">
                                  {currentLesson.pdfUrl}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={currentLesson.pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold transition-colors"
                          >
                            <ExternalLink size={13} />
                            <span>ดูตัวอย่าง (Preview)</span>
                          </a>
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer">
                            <Upload size={13} />
                            <span>เปลี่ยนไฟล์</span>
                            <input
                              type="file"
                              accept="application/pdf,.pdf"
                              disabled={busy || uploadingPdfIndex !== null}
                              style={{ display: "none" }}
                              onChange={(e) => {
                                if (e.target.files && e.target.files[0]) {
                                  void handleSinglePdfUpload(
                                    safeLessonIdx,
                                    e.target.files[0],
                                  );
                                  e.target.value = "";
                                }
                              }}
                            />
                          </label>
                        </div>
                      </div>
                    ) : (
                      <label
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDraggingPdfIndex(safeLessonIdx);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (draggingPdfIndex === safeLessonIdx)
                            setDraggingPdfIndex(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDraggingPdfIndex(null);
                          if (
                            e.dataTransfer.files &&
                            e.dataTransfer.files.length > 0
                          ) {
                            void handleSinglePdfUpload(
                              safeLessonIdx,
                              e.dataTransfer.files[0],
                            );
                          }
                        }}
                        className={`flex flex-col items-center justify-center p-5 rounded-xl border-2 border-dashed transition-all cursor-pointer text-center ${
                          draggingPdfIndex === safeLessonIdx
                            ? "border-emerald-600 bg-emerald-50/80"
                            : "border-emerald-300/80 bg-white hover:border-emerald-500 hover:bg-emerald-50/40"
                        }`}
                      >
                        <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-2">
                          <Upload size={20} />
                        </div>
                        <span className="text-xs sm:text-sm font-bold text-slate-800">
                          {uploadingPdfIndex === safeLessonIdx
                            ? "กำลังอัปโหลดไฟล์ PDF..."
                            : "ลากไฟล์ PDF มาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์"}
                        </span>
                        <span className="text-[11px] text-slate-500 mt-0.5">
                          รองรับเฉพาะไฟล์ .pdf ขนาดไม่เกิน 20MB
                        </span>
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          disabled={busy || uploadingPdfIndex !== null}
                          style={{ display: "none" }}
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              void handleSinglePdfUpload(
                                safeLessonIdx,
                                e.target.files[0],
                              );
                              e.target.value = "";
                            }
                          }}
                        />
                      </label>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <span className="text-xs font-medium text-slate-600 shrink-0">
                        หรือระบุลิงก์ไฟล์ PDF:
                      </span>
                      <input
                        type="text"
                        placeholder="https://... หรือ /pdfs/..."
                        value={currentLesson.pdfUrl || ""}
                        onChange={(e) =>
                          setEditor({
                            ...editor,
                            lessons: editor.lessons.map((x, j) =>
                              j === safeLessonIdx
                                ? { ...x, type: "pdf", pdfUrl: e.target.value }
                                : x,
                            ),
                          })
                        }
                        className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      />
                    </div>

                    {pdfUploadErrors[safeLessonIdx] && (
                      <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                        {pdfUploadErrors[safeLessonIdx]}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl border border-gray-200/80 bg-gray-50/50 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-800">
                        <Video size={15} className="text-emerald-700" />
                        วิดีโอประจำบทเรียน (MP4 / WebM / MOV)
                      </span>
                      {currentLesson.videoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditor({
                              ...editor,
                              lessons: editor.lessons.map((x, j) =>
                                j === safeLessonIdx
                                  ? {
                                      ...x,
                                      videoUrl: "",
                                      videoDurationSeconds: undefined,
                                    }
                                  : x,
                              ),
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <X size={13} />
                          <span>ลบวิดีโอ</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <label
                        className={`px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer shrink-0 ${
                          uploadingIndex !== null
                            ? "opacity-60 pointer-events-none"
                            : ""
                        }`}
                      >
                        <Upload size={14} />
                        <span>
                          {uploadingIndex === safeLessonIdx
                            ? uploadStatus || "กำลังอัปโหลด…"
                            : "อัปโหลดไฟล์วิดีโอ"}
                        </span>
                        <input
                          type="file"
                          accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                          disabled={busy || uploadingIndex !== null}
                          style={{ display: "none" }}
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              handleSingleVideoUpload(
                                safeLessonIdx,
                                e.target.files[0],
                              );
                              e.target.value = "";
                            }
                          }}
                        />
                      </label>

                      <span className="text-xs text-gray-400 text-center shrink-0">
                        หรือใส่ลิงก์
                      </span>

                      <input
                        type="text"
                        placeholder="https://drive.google.com/... หรือ /api/videos/..."
                        value={currentLesson.videoUrl || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          const isGDrive = isGoogleDriveVideoUrl(val);
                          setEditor({
                            ...editor,
                            lessons: editor.lessons.map((x, j) =>
                              j === safeLessonIdx
                                ? {
                                    ...x,
                                    videoUrl: val,
                                    ...(isGDrive && !x.videoDurationSeconds
                                      ? {
                                          videoDurationSeconds: Math.max(
                                            60,
                                            (Number(x.minutes) || 10) * 60,
                                          ),
                                        }
                                      : {}),
                                  }
                                : x,
                            ),
                          });
                        }}
                        onBlur={async (e) => {
                          const val = e.target.value.trim();
                          if (
                            val &&
                            !isGoogleDriveVideoUrl(val) &&
                            !currentLesson.videoDurationSeconds
                          ) {
                            const dur = await detectVideoDuration(val);
                            if (dur > 0) {
                              setEditor((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      lessons: prev.lessons.map((x, j) =>
                                        j === safeLessonIdx
                                          ? {
                                              ...x,
                                              videoDurationSeconds: dur,
                                              minutes: Math.max(
                                                1,
                                                Math.ceil(dur / 60),
                                              ),
                                            }
                                          : x,
                                      ),
                                    }
                                  : prev,
                              );
                            }
                          }
                        }}
                        className="flex-1 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-800 focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    {uploadingIndex === safeLessonIdx && (
                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-emerald-900 truncate">
                            {uploadStatus || "กำลังอัปโหลดวิดีโอ…"}
                          </span>
                          <span className="font-extrabold text-emerald-700 shrink-0 tabular-nums">
                            {typeof uploadProgress === "number"
                              ? `${uploadProgress}%`
                              : "0%"}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-emerald-200/70 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 transition-all duration-200"
                            style={{
                              width: `${Math.max(
                                2,
                                Math.min(100, uploadProgress ?? 0),
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {currentLesson.videoUrl &&
                      getGoogleDriveEmbedUrl(currentLesson.videoUrl) && (
                        <div className="px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-800 flex items-center gap-2">
                          <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                          <span>
                            ตรวจพบลิงก์ Google Drive — ระบบจะแปลงเป็นตัวเล่น Embed อัตโนมัติ (กรุณาตั้งค่าแชร์ไฟล์เป็น &ldquo;ทุกคนที่มีลิงก์สามารถดูได้&rdquo;)
                          </span>
                        </div>
                      )}

                    {currentLesson.videoUrl && (
                      <div className="p-2.5 rounded-xl bg-white border border-emerald-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2
                            size={15}
                            className="text-emerald-600 shrink-0"
                          />
                          <span className="text-gray-700 truncate">
                            ไฟล์วิดีโอ:{" "}
                            <code className="text-emerald-800 font-semibold">
                              {currentLesson.videoUrl}
                            </code>
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-gray-500">ความยาว (วินาที):</span>
                          <input
                            type="number"
                            min={1}
                            max={86400}
                            step={1}
                            value={currentLesson.videoDurationSeconds ?? ""}
                            onChange={(e) => {
                              const sec = Number(e.target.value);
                              setEditor({
                                ...editor,
                                lessons: editor.lessons.map((x, j) =>
                                  j === safeLessonIdx
                                    ? {
                                        ...x,
                                        videoDurationSeconds: sec,
                                        minutes:
                                          sec > 0
                                            ? Math.max(1, Math.ceil(sec / 60))
                                            : x.minutes,
                                      }
                                    : x,
                                ),
                              });
                            }}
                            className="w-20 px-2 py-1 rounded-lg border border-gray-200 text-xs text-gray-800"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ---------------------------------------------------------------
            แท็บที่ 3: แบบทดสอบท้ายคอร์ส (Clean Quiz Builder 2 คอลัมน์)
           --------------------------------------------------------------- */}
        {activeStep === "quiz" && (
          <div className="space-y-4">
            {/* Hidden File Input สำหรับนำเข้าไฟล์ข้อสอบ Excel / CSV */}
            <input
              ref={quizFileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleImportQuizFile}
              className="hidden"
              aria-label="เลือกไฟล์ข้อสอบ Excel หรือ CSV"
            />

            {/* แถบแจ้งเตือนผลการนำเข้าไฟล์ข้อสอบ */}
            {quizImportFeedback && (
              <div
                className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
                  quizImportFeedback.type === "success"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-rose-50 border-rose-200 text-rose-700"
                }`}
              >
                <div className="flex items-center gap-2">
                  {quizImportFeedback.type === "success" ? (
                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle size={15} className="text-rose-600 shrink-0" />
                  )}
                  <span>{quizImportFeedback.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setQuizImportFeedback(null)}
                  className="bg-transparent p-1 rounded-lg hover:bg-black/5 text-current cursor-pointer shrink-0"
                  aria-label="ปิดข้อความแจ้งเตือน"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* การตั้งค่าเกณฑ์คะแนนสอบผ่านประจำหลักสูตร */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center shrink-0">
                    <Award size={19} />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor="course-passing-score-input"
                      className="block text-sm font-bold text-gray-900"
                    >
                      เกณฑ์คะแนนสอบผ่าน (%)
                    </label>
                    <p className="m-0 mt-0.5 text-xs text-gray-500 leading-relaxed">
                      กำหนดเกณฑ์คะแนนผ่านตั้งแต่ 1 - 100% (หากเว้นว่างไว้ ระบบจะตั้งค่าเริ่มต้นเป็น {DEFAULT_PASSING_SCORE}% อัตโนมัติ)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="relative w-32">
                    <input
                      id="course-passing-score-input"
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      placeholder={String(DEFAULT_PASSING_SCORE)}
                      value={editor.passingScore ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (raw === "") {
                          setEditor({ ...editor, passingScore: undefined });
                          return;
                        }
                        const num = Number(raw);
                        if (Number.isFinite(num)) {
                          setEditor({ ...editor, passingScore: num });
                        }
                      }}
                      className="w-full pl-3.5 pr-8 py-2 rounded-xl border border-gray-200 bg-white text-sm font-bold text-gray-900 tabular-nums focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 pointer-events-none">
                      %
                    </span>
                  </div>

                  {quizList.length > 0 && (
                    <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-xs font-semibold text-emerald-800 whitespace-nowrap tabular-nums">
                      เกณฑ์ผ่าน {resolveCoursePassingScore(editor)}% (ถูกอย่างน้อย{" "}
                      {Math.ceil((quizList.length * resolveCoursePassingScore(editor)) / 100)}/
                      {quizList.length} ข้อ)
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* ฝั่งซ้าย (lg:col-span-4) — รายการข้อสอบ + การ์ดผู้รับรองใบประกาศนียบัตร */}
              <div className="lg:col-span-4 space-y-4">
                <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-gray-900 m-0">
                      รายการคำถาม ({quizList.length})
                    </h3>
                    <p
                      className="m-0 text-[11px] text-gray-500"
                      style={{ lineHeight: 1.35 }}
                    >
                      คลิกเลือกข้อสอบเพื่อแก้ไขคำถามและเฉลย
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const nextList: Quiz[] = [
                        ...quizList,
                        {
                          question: "",
                          options: ["", "", "", ""],
                          answer: 0,
                        },
                      ];
                      updateQuizList(nextList);
                      setSelectedQuizIdx(nextList.length - 1);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>เพิ่มคำถาม</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
                  {quizList.map((qItem, qIdx) => {
                    const isSelected = safeQuizIdx === qIdx;
                    const isComplete =
                      Boolean(qItem.question.trim()) &&
                      qItem.options.every((o) => Boolean(o.trim()));

                    return (
                      <div
                        key={qIdx}
                        onClick={() => setSelectedQuizIdx(qIdx)}
                        className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? "border-emerald-500 bg-emerald-50/60 ring-1 ring-emerald-500/20"
                            : "border-gray-100 bg-white hover:border-emerald-200 hover:bg-gray-50/60"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ${
                              isSelected
                                ? "bg-emerald-700 text-white"
                                : "bg-gray-100 text-gray-600"
                            }`}
                          >
                            {qIdx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-gray-900 truncate">
                              {qItem.question || `คำถามข้อที่ ${qIdx + 1}`}
                            </div>
                            <div className="text-[10px] text-gray-500 flex items-center gap-1.5 mt-0.5">
                              <span>{qItem.options.length} ตัวเลือก</span>
                              <span>•</span>
                              <span
                                className={
                                  isComplete
                                    ? "text-emerald-600 font-semibold"
                                    : "text-amber-600"
                                }
                              >
                                {isComplete
                                  ? `เฉลยข้อ ${qItem.answer + 1}`
                                  : "รอระบุข้อมูล"}
                              </span>
                            </div>
                          </div>
                        </div>

                        {quizList.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const nextList = quizList.filter(
                                (_, idx) => idx !== qIdx,
                              );
                              updateQuizList(nextList);
                              setSelectedQuizIdx(
                                Math.max(0, Math.min(safeQuizIdx, nextList.length - 1)),
                              );
                            }}
                            className="bg-transparent p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                            title="ลบคำถามข้อนี้"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* จุดที่ 2: กล่อง Dropzone นำเข้าข้อสอบจากไฟล์ Excel / CSV ใต้รายการคำถาม */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => quizFileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      quizFileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingQuizFile(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingQuizFile(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingQuizFile(false);
                    const droppedFile = e.dataTransfer.files?.[0];
                    if (droppedFile) {
                      processQuizFile(droppedFile);
                    }
                  }}
                  className={`border border-dashed border-emerald-300 bg-emerald-50/40 rounded-xl p-3 text-center cursor-pointer hover:bg-emerald-50 mt-3 transition-colors ${
                    isDraggingQuizFile
                      ? "border-emerald-500 bg-emerald-100/70 ring-2 ring-emerald-500/20"
                      : ""
                  }`}
                >
                  <div className="flex flex-col items-center justify-center gap-1">
                    <div className="w-8 h-8 rounded-lg bg-white border border-emerald-200/80 text-emerald-600 flex items-center justify-center shadow-2xs">
                      <FileSpreadsheet size={16} />
                    </div>
                    <div className="text-xs font-semibold text-emerald-800">
                      นำเข้าข้อสอบจากไฟล์ Excel / CSV
                    </div>
                    <div className="text-[11px] text-gray-500">
                      คลิกเลือกไฟล์ หรือลากไฟล์ .xlsx, .xls, .csv มาวางที่นี่
                    </div>
                  </div>
                </div>
                </div>

                {/* การ์ดผู้รับรองใบประกาศนียบัตร (ไม่บังคับ) — วางใต้การ์ดรายการคำถามในคอลัมน์ซ้ายแบบ Vertical Stack */}
                <div
                  className={`bg-white rounded-2xl border shadow-xs p-4 transition-all ${
                    isSignatoryEnabled
                      ? "border-emerald-200/90"
                      : "border-gray-100"
                  }`}
                >
                  {/* ด้านบน: ไอคอน + หัวข้อ + ป้ายสถานะ + คำอธิบายสั้นๆ */}
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                          isSignatoryEnabled
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                            : "bg-slate-50 text-slate-500 border-slate-200/80"
                        }`}
                      >
                        <PenTool size={16} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="m-0 text-xs sm:text-sm font-bold text-gray-900 leading-snug">
                            ผู้รับรองใบประกาศนียบัตร (ไม่บังคับ)
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              isSignatoryEnabled
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-500 border-slate-200"
                            }`}
                          >
                            {isSignatoryEnabled
                              ? "เปิดใช้งาน"
                              : "ไม่ระบุผู้รับรอง"}
                          </span>
                        </div>
                        <p className="m-0 mt-1 text-[11px] text-gray-500 leading-relaxed">
                          {isSignatoryEnabled
                            ? editor.certificateSignatoryName?.trim()
                              ? `ผู้รับรอง: ${editor.certificateSignatoryName.trim()}${editor.certificateSignatoryTitle?.trim() ? ` (${editor.certificateSignatoryTitle.trim()})` : ""}`
                              : "กรอกชื่อ ตำแหน่ง และอัปโหลดรูปลายเซ็นด้านล่าง"
                            : "หากไม่เปิดใช้งาน ใบประกาศนียบัตรจะแสดงโดยไม่มีชื่อผู้รับรองและลายเซ็น"}
                        </p>
                      </div>
                    </div>

                    {/* ด้านล่าง: ปุ่มเต็มความกว้าง หรือแถบควบคุม ย่อ/ปิดใช้งาน */}
                    {!isSignatoryEnabled ? (
                      <button
                        type="button"
                        onClick={() => handleToggleSignatory(true)}
                        className="w-full py-2.5 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                      >
                        <Plus size={14} />
                        <span>เพิ่มผู้รับรองบนเกียรติบัตร</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setIsSignatoryExpanded((prev) => !prev)
                          }
                          className="flex-1 py-2 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                          {isSignatoryExpanded ? (
                            <>
                              <ChevronUp size={14} />
                              <span>ย่อฟอร์ม</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown size={14} />
                              <span>แก้ไขรายละเอียด</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={isSignatoryEnabled}
                          aria-label="ปิดการแสดงผู้รับรองบนใบประกาศนียบัตร"
                          onClick={() => handleToggleSignatory(false)}
                          className="py-2 px-3 rounded-xl bg-emerald-50 hover:bg-rose-50 text-emerald-800 hover:text-rose-700 border border-emerald-200 hover:border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                          title="คลิกเพื่อปิดและไม่แสดงผู้รับรองบนใบประกาศนียบัตร"
                        >
                          <span className="w-7 h-4 rounded-full bg-emerald-600 relative inline-flex items-center px-0.5 transition-colors">
                            <span className="w-3 h-3 rounded-full bg-white shadow-2xs translate-x-3 transition-transform" />
                          </span>
                          <span>ปิดใช้งาน</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* ฟอร์มขยายแนวตั้ง 1 คอลัมน์ (flex-col gap-3) พอดีความกว้างคอลัมน์ซ้าย */}
                  {isSignatoryEnabled && isSignatoryExpanded && (
                    <div className="mt-3.5 pt-3.5 border-t border-emerald-100/90 flex flex-col gap-3 animate-in fade-in duration-150">
                      {companyHasDefaultSignatory && activeCompanyRecord && (
                        <button
                          type="button"
                          onClick={() => {
                            setSignatureError(null);
                            setEditor({
                              ...editor,
                              includeCertificateSignatory: true,
                              certificateSignatoryName:
                                activeCompanyRecord.certificateSignatoryName?.trim() ||
                                "",
                              certificateSignatoryTitle:
                                activeCompanyRecord.certificateSignatoryTitle?.trim() ||
                                "",
                              certificateSignatureUrl:
                                activeCompanyRecord.certificateSignatureUrl?.trim() ||
                                "",
                            });
                          }}
                          className="w-full py-1.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <RefreshCw size={12} />
                          <span>ดึงค่าเริ่มต้นของบริษัท ({effectiveCompany})</span>
                        </button>
                      )}

                      <div>
                        <label
                          htmlFor="course-signatory-name"
                          className="block text-xs font-bold text-gray-700 mb-1"
                        >
                          ชื่อผู้รับรอง
                        </label>
                        <input
                          id="course-signatory-name"
                          type="text"
                          maxLength={150}
                          placeholder="เช่น นายสมชาย ใจดี"
                          value={editor.certificateSignatoryName || ""}
                          onChange={(e) => {
                            setEditor({
                              ...editor,
                              includeCertificateSignatory: true,
                              certificateSignatoryName: e.target.value,
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="course-signatory-title"
                          className="block text-xs font-bold text-gray-700 mb-1"
                        >
                          ตำแหน่งผู้รับรอง
                        </label>
                        <input
                          id="course-signatory-title"
                          type="text"
                          maxLength={150}
                          placeholder="เช่น ผู้อำนวยการฝ่ายทรัพยากรบุคคล"
                          value={editor.certificateSignatoryTitle || ""}
                          onChange={(e) => {
                            setEditor({
                              ...editor,
                              includeCertificateSignatory: true,
                              certificateSignatoryTitle: e.target.value,
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                        />
                      </div>

                      <div className="space-y-2">
                        <label className="block text-xs font-bold text-gray-700">
                          รูปลายเซ็นผู้รับรอง
                        </label>

                        <input
                          ref={signatureFileInputRef}
                          type="file"
                          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                          className="hidden"
                          aria-label="เลือกไฟล์รูปลายเซ็นผู้รับรอง"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              void handleUploadSignatureFile(file);
                              e.target.value = "";
                            }
                          }}
                        />

                        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3 flex flex-col items-center gap-2.5">
                          {/* พรีวิวรูปลายเซ็น + เส้นลายเซ็น */}
                          <div className="w-full bg-[#FDFBF7] border border-slate-200/80 rounded-xl px-3 py-2.5 text-center">
                            <div className="h-12 flex items-end justify-center">
                              {editor.certificateSignatureUrl ? (
                                <img
                                  src={editor.certificateSignatureUrl}
                                  alt="ตัวอย่างรูปลายเซ็นผู้รับรอง"
                                  className="max-h-12 w-auto max-w-[160px] object-contain mx-auto select-none"
                                />
                              ) : (
                                <span className="text-[11px] text-slate-400 italic pb-1">
                                  ยังไม่ได้อัปโหลดรูปลายเซ็น
                                </span>
                              )}
                            </div>
                            <div className="border-b border-slate-400 w-32 mx-auto my-1.5" />
                            <p className="m-0 text-xs font-bold text-slate-800 truncate">
                              {editor.certificateSignatoryName?.trim() ||
                                DEFAULT_CERTIFICATE_SIGNATORY_NAME}
                            </p>
                            <p className="m-0 text-[10px] text-slate-500 truncate mt-0.5">
                              {editor.certificateSignatoryTitle?.trim() ||
                                DEFAULT_CERTIFICATE_SIGNATORY_TITLE}
                            </p>
                          </div>

                          <div className="w-full flex flex-col gap-1.5">
                            <button
                              type="button"
                              disabled={uploadingSignature || deletingSignature}
                              onClick={() =>
                                signatureFileInputRef.current?.click()
                              }
                              className="w-full py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {uploadingSignature ? (
                                <>
                                  <Loader2 size={13} className="animate-spin" />
                                  <span>กำลังอัปโหลด...</span>
                                </>
                              ) : (
                                <>
                                  <Upload size={13} />
                                  <span>
                                    {editor.certificateSignatureUrl
                                      ? "เปลี่ยนรูปลายเซ็น"
                                      : "อัปโหลดรูปลายเซ็น"}
                                  </span>
                                </>
                              )}
                            </button>

                            {editor.certificateSignatureUrl && (
                              <button
                                type="button"
                                disabled={
                                  uploadingSignature || deletingSignature
                                }
                                onClick={() => void handleRemoveSignature()}
                                className="w-full py-1.5 px-3 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {deletingSignature ? (
                                  <>
                                    <Loader2
                                      size={13}
                                      className="animate-spin"
                                    />
                                    <span>กำลังลบ...</span>
                                  </>
                                ) : (
                                  <>
                                    <Trash2 size={13} />
                                    <span>ลบรูปลายเซ็น</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>

                          <p className="m-0 text-[10px] text-slate-500 text-center">
                            แนะนำไฟล์ PNG พื้นหลังโปร่งใส ขนาดไม่เกิน 2MB
                          </p>
                        </div>

                        {signatureError && (
                          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-2">
                            <AlertCircle size={13} className="shrink-0" />
                            <span>{signatureError}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* ฝั่งขวา (lg:col-span-8) — ฟอร์มแก้ไขคำถามและตัวเลือก */}
              {currentQuiz && (
                <div className="lg:col-span-8 bg-white rounded-2xl border border-gray-100 shadow-xs p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100">
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center justify-center">
                        Q{safeQuizIdx + 1}
                      </span>
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-gray-900 m-0">
                          ตั้งค่าคำถามข้อที่ {safeQuizIdx + 1}
                        </h3>
                        <p
                          className="m-0 text-xs text-gray-500"
                          style={{ lineHeight: 1.35 }}
                        >
                          กรอกโจทย์คำถามและคลิกปุ่มหน้าตัวเลือกเพื่อกำหนดเฉลยที่ถูกต้อง
                        </p>
                      </div>
                    </div>

                    {/* จุดที่ 1: แถบปุ่ม Action ด้านบนขวา (นำเข้า Excel/CSV, โหลดไฟล์ตัวอย่าง, ใส่ชุดคำถามตัวอย่าง) */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => quizFileInputRef.current?.click()}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                      >
                        <Upload size={13} />
                        <span>นำเข้า Excel/CSV</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadQuizTemplate}
                        className="bg-white border border-gray-200 ring-1 ring-inset ring-gray-200 hover:bg-gray-50 text-gray-700 rounded-xl px-3 py-2 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Download size={13} />
                        <span>โหลดไฟล์ตัวอย่าง</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (safeQuizIdx === 0 && !editor.quizzes) {
                            autoFillQuiz();
                          } else {
                            const courseTitle =
                              editor.title.trim() || "หลักสูตรนี้";
                            const updated = quizList.map((q, idx) =>
                              idx === safeQuizIdx
                                ? {
                                    question:
                                      safeQuizIdx === 0
                                        ? `ข้อใดคือเป้าหมายสำคัญของการเรียนรู้ในหลักสูตร "${courseTitle}"?`
                                        : `ข้อใดเป็นแนวทางปฏิบัติที่ถูกต้องจากการศึกษา "${courseTitle}"?`,
                                    options: [
                                      "ปฏิบัติตามมาตรฐานและขั้นตอนที่กำหนดอย่างเคร่งครัด",
                                      "ข้ามขั้นตอนความปลอดภัยเพื่อความรวดเร็ว",
                                      "ละเลยการตรวจสอบความพร้อมก่อนเริ่มงาน",
                                      "ไม่จำเป็นต้องทบทวนเนื้อหาเมื่อเกิดข้อสงสัย",
                                    ],
                                    answer: 0,
                                  }
                                : q,
                            );
                            updateQuizList(updated);
                          }
                        }}
                        className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Wand2 size={13} />
                        <span>ใส่ชุดคำถามตัวอย่าง</span>
                      </button>
                    </div>
                  </div>

                {/* โจทย์คำถาม */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5">
                    โจทย์คำถาม <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={currentQuiz.question}
                    placeholder="ระบุคำถามสำหรับประเมินความเข้าใจของผู้เรียน..."
                    onChange={(e) => {
                      const nextList = quizList.map((q, idx) =>
                        idx === safeQuizIdx
                          ? { ...q, question: e.target.value }
                          : q,
                      );
                      updateQuizList(nextList);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>

                {/* รายการตัวเลือก + ปุ่มคลิกเลือกเฉลยสีเขียวชัดเจน */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-gray-700">
                      ตัวเลือกคำตอบ (คลิกปุ่มด้านขวาเพื่อตั้งเป็นเฉลยที่ถูกต้อง)
                    </span>
                    {currentQuiz.options.length < 4 && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextList = quizList.map((q, idx) =>
                            idx === safeQuizIdx
                              ? { ...q, options: [...q.options, ""] }
                              : q,
                          );
                          updateQuizList(nextList);
                        }}
                        className="bg-transparent text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus size={13} />
                        <span>เพิ่มตัวเลือกที่ 4</span>
                      </button>
                    )}
                  </div>

                  {currentQuiz.options.map((opt, optIdx) => {
                    const isCorrect = currentQuiz.answer === optIdx;
                    const letter = ["A", "B", "C", "D", "E", "F"][optIdx] || String(optIdx + 1);

                    return (
                      <div
                        key={optIdx}
                        className={`p-2.5 rounded-xl border transition-all flex items-center gap-2.5 ${
                          isCorrect
                            ? "border-emerald-500 bg-emerald-50/40 ring-1 ring-emerald-500/20"
                            : "border-gray-200 bg-white"
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ${
                            isCorrect
                              ? "bg-emerald-700 text-white"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {letter}
                        </span>

                        <input
                          type="text"
                          value={opt}
                          placeholder={`ระบุตัวเลือกข้อ ${letter}...`}
                          onChange={(e) => {
                            const nextList = quizList.map((q, idx) =>
                              idx === safeQuizIdx
                                ? {
                                    ...q,
                                    options: q.options.map((x, j) =>
                                      j === optIdx ? e.target.value : x,
                                    ),
                                  }
                                : q,
                            );
                            updateQuizList(nextList);
                          }}
                          className="flex-1 px-3 py-1.5 rounded-lg border border-transparent focus:border-emerald-500 bg-transparent text-xs sm:text-sm text-gray-900 focus:bg-white focus:outline-none"
                        />

                        <button
                          type="button"
                          onClick={() => {
                            const nextList = quizList.map((q, idx) =>
                              idx === safeQuizIdx
                                ? { ...q, answer: optIdx }
                                : q,
                            );
                            updateQuizList(nextList);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-all cursor-pointer ${
                            isCorrect
                              ? "bg-emerald-700 text-white shadow-2xs"
                              : "bg-gray-100 hover:bg-emerald-50 text-gray-600 hover:text-emerald-700"
                          }`}
                        >
                          <Check size={12} />
                          <span>{isCorrect ? "เฉลยที่ถูกต้อง" : "ตั้งเป็นเฉลย"}</span>
                        </button>

                        {currentQuiz.options.length > 3 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextOptions = currentQuiz.options.filter(
                                (_, j) => j !== optIdx,
                              );
                              const nextAnswer =
                                currentQuiz.answer >= nextOptions.length
                                  ? 0
                                  : currentQuiz.answer;
                              const nextList = quizList.map((q, idx) =>
                                idx === safeQuizIdx
                                  ? {
                                      ...q,
                                      options: nextOptions,
                                      answer: nextAnswer,
                                    }
                                  : q,
                              );
                              updateQuizList(nextList);
                            }}
                            className="bg-transparent p-1 text-gray-400 hover:text-rose-600 cursor-pointer shrink-0"
                            title="ลบตัวเลือกนี้"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            </div>
          </div>
        )}
      </div>

      {/* =================================================================
          5. แถบนำทางด้านล่าง (Step Navigation Footer)
         ================================================================= */}
      <div className="px-4 sm:px-6 py-3.5 bg-white border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <Sparkles size={14} className="text-emerald-600 shrink-0" />
          <span>
            รวม {editor.lessons.length} บทเรียน ({totalMinutes} นาที) · แบบทดสอบ{" "}
            {quizList.length} ข้อ · เกณฑ์ผ่าน {resolveCoursePassingScore(editor)}%
          </span>
        </div>

        <div className="flex items-center gap-2.5 ml-auto">
          {activeStep === "lessons" && (
            <button
              type="button"
              onClick={() => setActiveStep("info")}
              className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>ย้อนกลับ: ข้อมูลคอร์ส</span>
            </button>
          )}

          {activeStep === "quiz" && (
            <button
              type="button"
              onClick={() => setActiveStep("lessons")}
              className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>ย้อนกลับ: จัดการบทเรียน</span>
            </button>
          )}

          {activeStep === "info" && (
            <button
              type="button"
              onClick={() => setActiveStep("lessons")}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <span>ถัดไป: จัดการบทเรียน ({editor.lessons.length})</span>
              <ArrowRight size={14} />
            </button>
          )}

          {activeStep === "lessons" && (
            <button
              type="button"
              onClick={() => setActiveStep("quiz")}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <span>ถัดไป: ตั้งค่าแบบทดสอบ ({quizList.length})</span>
              <ArrowRight size={14} />
            </button>
          )}

          {activeStep === "quiz" && (
            <button
              type="submit"
              disabled={
                busy || uploadingIndex !== null || uploadingPdfIndex !== null
              }
              className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <Save size={14} />
              <span>
                {busy ? "กำลังบันทึกคอร์ส…" : "บันทึกคอร์สเรียน"}
              </span>
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
