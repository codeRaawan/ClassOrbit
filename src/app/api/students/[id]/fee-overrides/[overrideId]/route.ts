import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateStudentMonthlyFeeObligations } from "@/lib/monthlyFees";
import { resolveStudentFeeAssessment } from "@/lib/feeOverrides";

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string; overrideId: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "fee:structure");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const { id: studentId, overrideId } = params;

  try {
    const override = await prisma.studentFeeOverride.findFirst({
      where: { id: overrideId, studentId, tenantId },
      include: { category: true },
    });

    if (!override) {
      return NextResponse.json(
        { success: false, error: "Fee override record not found" },
        { status: 404 }
      );
    }

    const sessionId = override.sessionId;

    // Delete override (or mark inactive) to restore standard fee
    await prisma.studentFeeOverride.delete({
      where: { id: overrideId },
    });

    // Audit log
    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: "FEE_OVERRIDE_RESTORE",
        entityType: "StudentFeeOverride",
        entityId: overrideId,
        detailsJson: JSON.stringify({
          studentId,
          categoryName: override.category.name,
          previousType: override.overrideType,
          previousAmount: override.amount,
        }),
      },
    });

    // Re-evaluate student's future unpaid obligations to restore standard class amounts
    const student = await prisma.student.findFirst({
      where: { id: studentId, tenantId },
      include: {
        enrollments: {
          where: { sessionId, status: "ACTIVE" },
          take: 1,
        },
      },
    });

    const activeEnrollment = student?.enrollments[0];
    if (activeEnrollment) {
      await generateStudentMonthlyFeeObligations({
        tenantId,
        studentId,
        sessionId,
        classId: activeEnrollment.classId,
      });
    }

    const updatedAssessment = activeEnrollment
      ? await resolveStudentFeeAssessment({
          tenantId,
          studentId,
          sessionId,
          classId: activeEnrollment.classId,
        })
      : null;

    return NextResponse.json({
      success: true,
      message: `Standard fee restored for ${override.category.name}`,
      assessment: updatedAssessment,
    });
  } catch (err: any) {
    console.error("Restore fee error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to restore standard fee" },
      { status: 500 }
    );
  }
}
