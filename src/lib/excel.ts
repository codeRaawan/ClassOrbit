import * as XLSX from "xlsx";
import type { ExcelImportRow } from "../types/index";

export interface ColumnMapping {
  rawHeader: string;
  mappedField: keyof ExcelImportRow | "ignore";
}

export const CANONICAL_FIELDS: { key: keyof ExcelImportRow; label: string; required: boolean }[] = [
  { key: "studentName", label: "Student Name", required: true },
  { key: "fatherName", label: "Father's Name", required: true },
  { key: "mobile", label: "Mobile Number", required: true },
  { key: "address", label: "Address", required: true },
  { key: "className", label: "Class", required: true },
  { key: "sectionName", label: "Section", required: true },
  { key: "sessionName", label: "Academic Session", required: false },
  { key: "admissionNumber", label: "Admission Number", required: false },
  { key: "motherName", label: "Mother's Name", required: false },
  { key: "dob", label: "Date of Birth (YYYY-MM-DD)", required: false },
  { key: "gender", label: "Gender (Male/Female/Other)", required: false },
  { key: "rollNumber", label: "Roll Number", required: false },
  { key: "commuteMethod", label: "Commute Method (Self/School Bus/Van)", required: false },
  { key: "transportStop", label: "Transport Stop / Route", required: false },
];

/**
 * Creates an official ClassOrbit Excel template with instructions and sample rows.
 */
export function generateStudentExcelTemplate(): Uint8Array {
  const headers = [
    "Student Name*",
    "Father's Name*",
    "Mobile Number*",
    "Address*",
    "Class*",
    "Section*",
    "Admission Number",
    "Mother's Name",
    "Date of Birth (YYYY-MM-DD)",
    "Gender",
    "Roll Number",
  ];

  const sampleData = [
    [
      "Aarav Sharma",
      "Rajesh Sharma",
      "9876543210",
      "Flat 402, Sunshine Heights, Civil Lines",
      "Class 10",
      "A",
      "ADM-2026-101",
      "Sunita Sharma",
      "2010-05-14",
      "Male",
      "1001",
    ],
    [
      "Diya Patel",
      "Mukesh Patel",
      "9823456789",
      "B-12 Greenwood Residency, Sector 4",
      "Class 10",
      "B",
      "ADM-2026-102",
      "Kavita Patel",
      "2010-08-22",
      "Female",
      "1002",
    ],
    [
      "Rohan Verma",
      "Suresh Verma",
      "9911223344",
      "House 55, Model Town, Phase 2",
      "Class 9",
      "A",
      "ADM-2026-103",
      "Anita Verma",
      "2011-03-09",
      "Male",
      "9001",
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleData]);

  // Set column widths for polished presentation
  ws["!cols"] = [
    { wch: 22 }, // Student Name
    { wch: 22 }, // Father Name
    { wch: 18 }, // Mobile
    { wch: 38 }, // Address
    { wch: 14 }, // Class
    { wch: 12 }, // Section
    { wch: 20 }, // Admission No
    { wch: 20 }, // Mother Name
    { wch: 26 }, // DOB
    { wch: 14 }, // Gender
    { wch: 14 }, // Roll No
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Students_Template");

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return buffer;
}

/**
 * Automatically matches raw spreadsheet headers to canonical fields.
 */
export function autoMapHeaders(rawHeaders: string[]): Record<string, keyof ExcelImportRow | "ignore"> {
  const mapping: Record<string, keyof ExcelImportRow | "ignore"> = {};

  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

  // Priority order: exact matches first, specific multi-word fields before generic single words
  const orderedKeys: { key: keyof ExcelImportRow; exact: string[]; contains: string[] }[] = [
    {
      key: "fatherName",
      exact: ["fathersname", "fathername", "father", "guardian", "guardiansname"],
      contains: ["father", "guardian"],
    },
    {
      key: "motherName",
      exact: ["mothersname", "mothername", "mother"],
      contains: ["mother"],
    },
    {
      key: "admissionNumber",
      exact: ["admissionnumber", "admissionno", "admnumber", "admno", "regno", "regnumber"],
      contains: ["admission", "admno", "regno"],
    },
    {
      key: "rollNumber",
      exact: ["rollnumber", "rollno", "roll"],
      contains: ["roll"],
    },
    {
      key: "sectionName",
      exact: ["section", "sectionname", "sec", "division"],
      contains: ["section", "sec"],
    },
    {
      key: "className",
      exact: ["class", "classname", "standard", "grade"],
      contains: ["class", "grade", "standard"],
    },
    {
      key: "sessionName",
      exact: ["session", "academicsession", "year", "sessionname"],
      contains: ["session"],
    },
    {
      key: "dob",
      exact: ["dateofbirth", "dob", "birthdate"],
      contains: ["birth", "dob"],
    },
    {
      key: "gender",
      exact: ["gender", "sex"],
      contains: ["gender", "sex"],
    },
    {
      key: "mobile",
      exact: ["mobile", "mobilenumber", "phone", "contact", "phonenumber", "cell", "contactno"],
      contains: ["mobile", "phone", "contact"],
    },
    {
      key: "address",
      exact: ["address", "residentialaddress", "city", "residence"],
      contains: ["address", "residence"],
    },
    {
      key: "commuteMethod",
      exact: ["commute", "transport", "transportmode", "commutemethod", "busmode"],
      contains: ["commute", "transport"],
    },
    {
      key: "transportStop",
      exact: ["stop", "busstop", "vanstop", "route", "pickupstop"],
      contains: ["stop", "route"],
    },
    {
      key: "studentName",
      exact: ["studentname", "nameofstudent", "student", "fullname", "name"],
      contains: ["student", "name"],
    },
  ];

  rawHeaders.forEach((header) => {
    const norm = clean(header);
    let matched: keyof ExcelImportRow | "ignore" = "ignore";

    // 1. Pass: check exact matches first across all keys
    for (const item of orderedKeys) {
      if (item.exact.includes(norm)) {
        matched = item.key;
        break;
      }
    }

    // 2. Pass: if no exact match, check contains in priority order
    if (matched === "ignore") {
      for (const item of orderedKeys) {
        if (item.contains.some((p) => norm.includes(p))) {
          matched = item.key;
          break;
        }
      }
    }

    mapping[header] = matched;
  });

  return mapping;
}

/**
 * Safely converts an Excel cell value to phone string preserving leading zeros.
 */
export function formatPhoneValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  let str = String(val).trim();
  // If Excel formatted as scientific notation e.g. 9.87654E+09
  if (str.includes("e") || str.includes("E")) {
    const num = Number(val);
    if (!isNaN(num)) str = num.toFixed(0);
  }
  // Strip non-digits except optional leading plus
  return str.replace(/[^0-9+]/g, "");
}

/**
 * Normalizes Excel dates (handles both serial numbers and text dates).
 */
export function normalizeExcelDate(val: unknown): string | undefined {
  if (!val) return undefined;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? undefined : val.toISOString().split("T")[0];
  }

  // If number, Excel date serial
  if (typeof val === "number" || (!isNaN(Number(val)) && !String(val).includes("-") && !String(val).includes("/"))) {
    const serial = Number(val);
    if (serial > 1000) {
      const utcDays = Math.floor(serial - 25569);
      const utcValue = utcDays * 86400;
      const date = new Date(utcValue * 1000);
      return date.toISOString().split("T")[0];
    }
  }

  const str = String(val).trim();
  const dateObj = new Date(str);
  if (!isNaN(dateObj.getTime())) {
    return dateObj.toISOString().split("T")[0];
  }

  // DD/MM/YYYY format parsing
  const parts = str.split(/[\/\-]/);
  if (parts.length === 3) {
    if (parts[2].length === 4) {
      // assume DD-MM-YYYY
      const d = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const y = parseInt(parts[2], 10);
      const dt = new Date(y, m, d);
      if (!isNaN(dt.getTime())) return dt.toISOString().split("T")[0];
    }
  }

  return undefined;
}

/**
 * Validates a single import row against business constraints.
 */
export function validateImportRow(
  row: ExcelImportRow,
  rowIdx: number,
  existingAdmissionNumbers: Set<string>,
  existingNameMobilePairs: Set<string>,
  batchAdmissionNumbers: Set<string>,
  batchNameMobilePairs: Set<string>
): { isValid: boolean; errors: string[] } {
  const errors: string[] = [];

  // 1. Required fields check
  if (!row.studentName || row.studentName.trim().length < 2) {
    errors.push("Student Name is required (minimum 2 characters).");
  }

  if (!row.fatherName || row.fatherName.trim().length < 2) {
    errors.push("Father's Name is required (minimum 2 characters).");
  }

  const mobile = formatPhoneValue(row.mobile);
  if (!mobile || mobile.length < 8 || mobile.length > 15) {
    errors.push("Valid Mobile Number is required (8-15 digits).");
  }

  if (!row.address || row.address.trim().length < 3) {
    errors.push("Address is required.");
  }

  if (!row.className || row.className.trim().length === 0) {
    errors.push("Class name is required.");
  }

  if (!row.sectionName || row.sectionName.trim().length === 0) {
    errors.push("Section name is required.");
  }

  // 2. Duplicate checks for Admission Number
  if (row.admissionNumber && row.admissionNumber.trim().length > 0) {
    const adm = row.admissionNumber.trim().toUpperCase();
    if (batchAdmissionNumbers.has(adm)) {
      errors.push(`Duplicate Admission Number '${adm}' found multiple times in this spreadsheet.`);
    } else if (existingAdmissionNumbers.has(adm)) {
      errors.push(`Admission Number '${adm}' already exists in the institution database.`);
    } else {
      batchAdmissionNumbers.add(adm);
    }
  }

  // 3. Duplicate checks for Student Name + Mobile
  if (row.studentName && mobile) {
    const pair = `${row.studentName.trim().toLowerCase()}_${mobile}`;
    if (batchNameMobilePairs.has(pair)) {
      errors.push(`Potential duplicate student: '${row.studentName}' with mobile '${mobile}' appears multiple times in file.`);
    } else if (existingNameMobilePairs.has(pair)) {
      errors.push(`Potential duplicate: '${row.studentName}' with mobile '${mobile}' is already registered in institution.`);
    } else {
      batchNameMobilePairs.add(pair);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}
