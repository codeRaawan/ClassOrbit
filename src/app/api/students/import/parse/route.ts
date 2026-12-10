import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  autoMapHeaders,
  validateImportRow,
  formatPhoneValue,
  normalizeExcelDate,
} from "@/lib/excel";
import { ExcelImportRow } from "@/types";

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "student:import");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { success: false, error: "No file uploaded" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Parse with SheetJS
    const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      return NextResponse.json(
        { success: false, error: "Spreadsheet contains no sheets" },
        { status: 400 }
      );
    }

    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];

    // Convert sheet to JSON array of objects
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawData = XLSX.utils.sheet_to_json<any>(worksheet, { defval: "" });

    if (rawData.length === 0) {
      return NextResponse.json(
        { success: false, error: "Spreadsheet is empty. No rows found." },
        { status: 400 }
      );
    }

    // Extract headers
    const rawHeaders = Object.keys(rawData[0]);
    const columnMapping = autoMapHeaders(rawHeaders);

    // Fetch existing admission numbers and student phone+name pairs in tenant for duplicate detection
    const [existingStudents] = await Promise.all([
      prisma.student.findMany({
        where: { tenantId },
        select: { admissionNumber: true, name: true, mobile: true },
      }),
    ]);

    const existingAdmissionNumbers = new Set(
      existingStudents.map((s) => s.admissionNumber.toUpperCase())
    );
    const existingNameMobilePairs = new Set(
      existingStudents.map((s) => `${s.name.trim().toLowerCase()}_${s.mobile.trim()}`)
    );

    const batchAdmissionNumbers = new Set<string>();
    const batchNameMobilePairs = new Set<string>();

    // Process and validate rows
    const parsedRows: ExcelImportRow[] = rawData.map((row, idx) => {
      // Map columns based on auto-mapping
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const item: any = { rowIdx: idx + 1 };

      for (const [header, canonicalKey] of Object.entries(columnMapping)) {
        if (canonicalKey !== "ignore") {
          const val = row[header];
          if (canonicalKey === "mobile") {
            item[canonicalKey] = formatPhoneValue(val);
          } else if (canonicalKey === "dob") {
            item[canonicalKey] = normalizeExcelDate(val) || (val ? String(val).trim() : "");
          } else {
            item[canonicalKey] = val !== undefined && val !== null ? String(val).trim() : "";
          }
        }
      }

      // Fill defaults if missing
      const candidateRow: ExcelImportRow = {
        studentName: item.studentName || "",
        fatherName: item.fatherName || "",
        mobile: item.mobile || "",
        address: item.address || "",
        className: item.className || "",
        sectionName: item.sectionName || "",
        sessionName: item.sessionName || "",
        admissionNumber: item.admissionNumber || "",
        motherName: item.motherName || "",
        dob: item.dob || "",
        gender: item.gender || "",
        rollNumber: item.rollNumber || "",
        rowIdx: idx + 1,
      };

      const validation = validateImportRow(
        candidateRow,
        idx + 1,
        existingAdmissionNumbers,
        existingNameMobilePairs,
        batchAdmissionNumbers,
        batchNameMobilePairs
      );

      candidateRow.isValid = validation.isValid;
      candidateRow.errors = validation.errors;

      return candidateRow;
    });

    const validRows = parsedRows.filter((r) => r.isValid).length;
    const invalidRows = parsedRows.filter((r) => !r.isValid).length;

    return NextResponse.json({
      success: true,
      fileName: file.name,
      sheetNames: workbook.SheetNames,
      selectedSheet: firstSheetName,
      rawHeaders,
      columnMapping,
      parsedRows,
      stats: {
        totalRows: parsedRows.length,
        validRows,
        invalidRows,
      },
    });
  } catch (err: unknown) {
    console.error("Parse spreadsheet error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to read spreadsheet file. Please check format." },
      { status: 500 }
    );
  }
}
