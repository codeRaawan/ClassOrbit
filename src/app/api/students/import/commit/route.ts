import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatPhoneValue } from "@/lib/excel";
import { generateStudentMonthlyFeeObligations } from "@/lib/monthlyFees";
import { ExcelImportRow } from "@/types";

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "student:import");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const { rows, fileName = "Import_Batch.xlsx", sessionId } = body;

    if (!rows || !Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json(
        { success: false, error: "No student records provided for import" },
        { status: 400 }
      );
    }

    // Determine target active session
    let targetSessionId = sessionId;
    if (!targetSessionId) {
      const cur = await prisma.academicSession.findFirst({
        where: { tenantId, isCurrent: true },
      });
      if (!cur) {
        return NextResponse.json(
          { success: false, error: "No active academic session found for tenant" },
          { status: 400 }
        );
      }
      targetSessionId = cur.id;
    }

    // Fetch existing classes & sections to map efficiently
    const existingClasses = await prisma.class.findMany({
      where: { tenantId },
      include: { sections: true, structures: { where: { sessionId: targetSessionId } } },
    });

    const classMap = new Map<string, typeof existingClasses[0]>();
    existingClasses.forEach((c) => classMap.set(c.name.trim().toLowerCase(), c));

    let successfulCount = 0;
    const failedRowsList: { rowIdx: number; name: string; error: string }[] = [];

    // Run transactional bulk import
    await prisma.$transaction(
      async (tx) => {
        let currentStudentCount = await tx.student.count({ where: { tenantId } });

        for (let i = 0; i < rows.length; i++) {
          const row: ExcelImportRow = rows[i];

          try {
            if (!row.studentName || !row.fatherName || !row.className || !row.sectionName) {
              throw new Error("Missing mandatory fields (Name, Father Name, Class, Section)");
            }

            const cleanClassName = row.className.trim();
            const cleanSectionName = row.sectionName.trim();
            const classKey = cleanClassName.toLowerCase();

            // Resolve or create Class
            let cls = classMap.get(classKey);
            if (!cls) {
              const highestOrder = await tx.class.findFirst({
                where: { tenantId },
                orderBy: { displayOrder: "desc" },
                select: { displayOrder: true },
              });
              const newOrder = (highestOrder?.displayOrder || 0) + 1;
              const createdCls = await tx.class.create({
                data: {
                  tenantId,
                  name: cleanClassName,
                  displayOrder: newOrder,
                },
                include: { sections: true, structures: true },
              });
              cls = createdCls;
              classMap.set(classKey, cls);
            }

            // Resolve or create Section
            let sec = cls.sections.find(
              (s) => s.name.trim().toLowerCase() === cleanSectionName.toLowerCase()
            );
            if (!sec) {
              sec = await tx.section.create({
                data: {
                  tenantId,
                  classId: cls.id,
                  name: cleanSectionName,
                  capacity: 40,
                },
              });
              cls.sections.push(sec);
            }

            // Generate admission number if missing
            let admNo = row.admissionNumber ? row.admissionNumber.trim().toUpperCase() : "";
            if (!admNo) {
              currentStudentCount++;
              const curYear = new Date().getFullYear();
              admNo = `ADM-${curYear}-${String(currentStudentCount).padStart(4, "0")}`;
            }

            const mobile = formatPhoneValue(row.mobile);

            // Create permanent Student record
            const student = await tx.student.create({
              data: {
                tenantId,
                admissionNumber: admNo,
                name: row.studentName.trim(),
                fatherName: row.fatherName.trim(),
                motherName: row.motherName ? row.motherName.trim() : null,
                dob: row.dob ? new Date(row.dob) : null,
                gender: row.gender ? row.gender.toUpperCase() : null,
                mobile: mobile || "0000000000",
                address: row.address ? row.address.trim() : "School Campus",
                commuteMethod: row.commuteMethod ? row.commuteMethod.trim().toUpperCase() : "SELF",
                transportStop: row.transportStop ? row.transportStop.trim() : null,
                status: "ACTIVE",
              },
            });

            // Create session-specific Enrollment
            await tx.studentEnrollment.create({
              data: {
                tenantId,
                studentId: student.id,
                sessionId: targetSessionId,
                classId: cls.id,
                sectionId: sec.id,
                rollNumber: row.rollNumber ? String(row.rollNumber).trim() : null,
                status: "ACTIVE",
              },
            });

            // Automatically generate month-by-month fee obligations including transport fee
            await generateStudentMonthlyFeeObligations({
              tenantId,
              studentId: student.id,
              sessionId: targetSessionId,
              classId: cls.id,
              tx,
            });

            successfulCount++;
          } catch (rowError: unknown) {
            const msg = rowError instanceof Error ? rowError.message : "Database insertion failed";
            failedRowsList.push({
              rowIdx: row.rowIdx || i + 1,
              name: row.studentName || `Row ${i + 1}`,
              error: msg,
            });
          }
        }

        // Record import batch
        await tx.importBatch.create({
          data: {
            tenantId,
            fileName,
            totalRows: rows.length,
            successfulRows: successfulCount,
            failedRows: failedRowsList.length,
            status: failedRowsList.length === 0 ? "COMPLETED" : "COMPLETED_WITH_WARNINGS",
            errorsJson: failedRowsList.length > 0 ? JSON.stringify(failedRowsList) : null,
            importedByUserId: user.userId,
          },
        });
      },
      { timeout: 30000 }
    );

    return NextResponse.json({
      success: true,
      summary: {
        totalSubmitted: rows.length,
        successfulImported: successfulCount,
        failedCount: failedRowsList.length,
        failedRows: failedRowsList,
      },
    });
  } catch (err: unknown) {
    console.error("Bulk commit import error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to commit import transaction." },
      { status: 500 }
    );
  }
}
