import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "student:read");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const searchParams = req.nextUrl.searchParams;

  const classId = searchParams.get("classId");
  const sectionId = searchParams.get("sectionId");
  const sessionId = searchParams.get("sessionId");

  let targetSessionId = sessionId;
  if (!targetSessionId) {
    const cur = await prisma.academicSession.findFirst({
      where: { tenantId, isCurrent: true },
    });
    targetSessionId = cur?.id || null;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {
    tenantId,
    isDeleted: false,
    status: { notIn: ["DELETED", "ARCHIVED"] },
  };

  if (targetSessionId || classId || sectionId) {
    where.enrollments = {
      some: {
        ...(targetSessionId && { sessionId: targetSessionId }),
        ...(classId && { classId }),
        ...(sectionId && { sectionId }),
      },
    };
  }

  const students = await prisma.student.findMany({
    where,
    orderBy: { admissionNumber: "asc" },
    include: {
      enrollments: {
        where: targetSessionId ? { sessionId: targetSessionId } : undefined,
        include: {
          class: true,
          section: true,
          session: true,
        },
        take: 1,
      },
      obligations: {
        where: targetSessionId ? { sessionId: targetSessionId } : undefined,
        take: 1,
      },
    },
  });

  const exportData = students.map((s) => {
    const en = s.enrollments[0];
    const ob = s.obligations[0];

    return {
      "Admission No": s.admissionNumber,
      "Student Name": s.name,
      "Father's Name": s.fatherName,
      "Mother's Name": s.motherName || "",
      "Class": en?.class.name || "",
      "Section": en?.section.name || "",
      "Roll No": en?.rollNumber || "",
      "Mobile Number": s.mobile,
      "Address": s.address,
      "Admission Date": s.admissionDate.toISOString().split("T")[0],
      "Fee Status": ob?.status || "N/A",
      "Total Fee (₹)": ob ? ob.netPayable : 0,
      "Paid Fee (₹)": ob ? ob.paidAmount : 0,
      "Balance (₹)": ob ? ob.balanceAmount : 0,
    };
  });

  const ws = XLSX.utils.json_to_sheet(exportData);
  ws["!cols"] = [
    { wch: 16 }, // Adm No
    { wch: 22 }, // Name
    { wch: 22 }, // Father
    { wch: 20 }, // Mother
    { wch: 14 }, // Class
    { wch: 12 }, // Section
    { wch: 12 }, // Roll
    { wch: 16 }, // Mobile
    { wch: 35 }, // Address
    { wch: 16 }, // Date
    { wch: 14 }, // Fee status
    { wch: 14 }, // Total
    { wch: 14 }, // Paid
    { wch: 14 }, // Balance
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Students");

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  return new Response(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Disposition": 'attachment; filename="ClassOrbit_Student_Directory.xlsx"',
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  });
}
