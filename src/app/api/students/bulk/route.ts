import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "class:manage");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const { action, studentIds, targetSessionId, targetClassId, targetSectionId } = body;

    if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "No student IDs provided" },
        { status: 400 }
      );
    }

    if (action === "PROMOTE") {
      if (!targetSessionId || !targetClassId || !targetSectionId) {
        return NextResponse.json(
          { success: false, error: "Target Session, Class, and Section are required for promotion" },
          { status: 400 }
        );
      }

      // Verify target session and class belong to tenant
      const [targetSession, targetClass, targetSection, structure] = await Promise.all([
        prisma.academicSession.findFirst({ where: { id: targetSessionId, tenantId } }),
        prisma.class.findFirst({ where: { id: targetClassId, tenantId } }),
        prisma.section.findFirst({ where: { id: targetSectionId, tenantId, classId: targetClassId } }),
        prisma.feeStructure.findFirst({ where: { tenantId, classId: targetClassId, sessionId: targetSessionId } }),
      ]);

      if (!targetSession || !targetClass || !targetSection) {
        return NextResponse.json(
          { success: false, error: "Invalid target session, class, or section" },
          { status: 400 }
        );
      }

      let promotedCount = 0;
      const skippedList: string[] = [];

      await prisma.$transaction(async (tx) => {
        for (const sId of studentIds) {
          // Check if student already enrolled in target session
          const existingTargetEn = await tx.studentEnrollment.findFirst({
            where: { tenantId, studentId: sId, sessionId: targetSessionId },
          });

          if (existingTargetEn) {
            skippedList.push(sId);
            continue;
          }

          // Mark past active enrollments as PROMOTED
          await tx.studentEnrollment.updateMany({
            where: { tenantId, studentId: sId, status: "ACTIVE" },
            data: { status: "PROMOTED" },
          });

          // Insert new session enrollment
          await tx.studentEnrollment.create({
            data: {
              tenantId,
              studentId: sId,
              sessionId: targetSessionId,
              classId: targetClassId,
              sectionId: targetSectionId,
              status: "ACTIVE",
            },
          });

          // If target class fee structure exists, assign obligation
          if (structure) {
            await tx.studentFeeObligation.create({
              data: {
                tenantId,
                studentId: sId,
                sessionId: targetSessionId,
                structureId: structure.id,
                baseAmount: structure.totalAmount,
                discountAmount: 0,
                netPayable: structure.totalAmount,
                paidAmount: 0,
                balanceAmount: structure.totalAmount,
                status: "UNPAID",
              },
            });
          }

          promotedCount++;
        }

        await tx.auditLog.create({
          data: {
            tenantId,
            userId: user.userId,
            action: "BULK_PROMOTION",
            entityType: "STUDENT",
            detailsJson: JSON.stringify({
              promotedCount,
              skippedCount: skippedList.length,
              targetClass: targetClass.name,
              targetSession: targetSession.name,
            }),
          },
        });
      });

      return NextResponse.json({
        success: true,
        message: `Successfully promoted ${promotedCount} students to ${targetClass.name} (${targetSession.name})`,
        promotedCount,
        skippedCount: skippedList.length,
      });
    }

    if (action === "ARCHIVE") {
      // Soft-archive students, preserving historical records
      await prisma.student.updateMany({
        where: { id: { in: studentIds }, tenantId },
        data: {
          status: "ARCHIVED",
          isDeleted: true,
          deletedAt: new Date(),
        },
      });

      await prisma.auditLog.create({
        data: {
          tenantId,
          userId: user.userId,
          action: "BULK_ARCHIVE",
          entityType: "STUDENT",
          detailsJson: JSON.stringify({ count: studentIds.length }),
        },
      });

      return NextResponse.json({
        success: true,
        message: `${studentIds.length} students archived safely. Historical financial and enrollment records preserved.`,
      });
    }

    return NextResponse.json(
      { success: false, error: "Invalid action type. Must be PROMOTE or ARCHIVE" },
      { status: 400 }
    );
  } catch (err: unknown) {
    console.error("Bulk action error:", err);
    return NextResponse.json(
      { success: false, error: "Bulk operation failed" },
      { status: 500 }
    );
  }
}
