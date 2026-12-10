import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateStudentMonthlyFeeObligations } from "@/lib/monthlyFees";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const searchParams = req.nextUrl.searchParams;

  const studentId = searchParams.get("studentId");
  const sessionId = searchParams.get("sessionId");
  const classId = searchParams.get("classId");
  const status = searchParams.get("status");

  // If user is STUDENT, enforce student can only view their own obligations!
  let targetStudentId = studentId;
  if (user.role === "STUDENT") {
    const studentUser = await prisma.student.findFirst({
      where: { tenantId, userId: user.userId },
    });
    if (!studentUser) {
      return NextResponse.json(
        { success: false, error: "No student profile linked to this account" },
        { status: 404 }
      );
    }
    targetStudentId = studentUser.id;
  }

  // Ensure student's fee obligations are strictly computed from admission date till present
  if (targetStudentId) {
    const studentEnrollment = await prisma.studentEnrollment.findFirst({
      where: {
        tenantId,
        studentId: targetStudentId,
        ...(sessionId ? { sessionId } : {}),
        status: "ACTIVE",
      },
    });
    if (studentEnrollment) {
      await generateStudentMonthlyFeeObligations({
        tenantId,
        studentId: targetStudentId,
        sessionId: studentEnrollment.sessionId,
        classId: studentEnrollment.classId,
      });
    }
  }

  const includeCancelled = searchParams.get("includeCancelled") === "true";
  const obligationType = searchParams.get("obligationType");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {
    tenantId,
    ...(!includeCancelled && { isCancelled: false }),
    ...(obligationType && { obligationType }),
    ...(targetStudentId && { studentId: targetStudentId }),
    ...(sessionId && { sessionId }),
    ...(status && { status }),
  };

  if (classId) {
    where.student = {
      enrollments: {
        some: { classId },
      },
    };
  }

  const obligations = await prisma.studentFeeObligation.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      student: {
        include: {
          enrollments: {
            where: sessionId ? { sessionId } : undefined,
            include: {
              class: true,
              section: true,
            },
            take: 1,
          },
        },
      },
      category: true,
      campaign: true,
      structure: {
        include: {
          items: {
            include: {
              category: true,
            },
          },
        },
      },
      session: true,
      allocations: {
        include: {
          payment: true,
        },
      },
      creditAllocations: {
        include: {
          credit: true,
        },
      },
    },
  });

  let availableCredit = 0;
  if (targetStudentId) {
    const credits = await prisma.studentCredit.findMany({
      where: { tenantId, studentId: targetStudentId, status: "ACTIVE" },
      select: { balanceAmount: true },
    });
    availableCredit = credits.reduce((sum: number, c: any) => sum + (c.balanceAmount || 0), 0);
  }

  return NextResponse.json({
    success: true,
    obligations,
    availableCredit: Math.max(0, availableCredit),
  });
}

export async function PUT(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  if (user.role !== "ACCOUNTANT" && user.role !== "PRINCIPAL" && user.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { success: false, error: "Forbidden: Insufficient permissions to adjust fee obligations" },
      { status: 403 }
    );
  }

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const { obligationId, discountAmount, concessionReason } = body;

    if (!obligationId) {
      return NextResponse.json(
        { success: false, error: "Obligation ID is required" },
        { status: 400 }
      );
    }

    const obligation = await prisma.studentFeeObligation.findFirst({
      where: { id: obligationId, tenantId },
    });

    if (!obligation) {
      return NextResponse.json(
        { success: false, error: "Fee obligation record not found" },
        { status: 404 }
      );
    }

    const discount = Math.max(0, Number(discountAmount) || 0);
    const netPayable = Math.max(0, obligation.baseAmount - discount);
    const balanceAmount = Math.max(0, netPayable - obligation.paidAmount);

    const newStatus =
      balanceAmount <= 0
        ? "PAID"
        : obligation.paidAmount > 0
        ? "PARTIAL"
        : "UNPAID";

    const updated = await prisma.studentFeeObligation.update({
      where: { id: obligationId },
      data: {
        discountAmount: discount,
        concessionReason: concessionReason ? concessionReason.trim() : null,
        netPayable,
        balanceAmount,
        status: newStatus,
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: "ADJUSTMENT",
        entityType: "FEE_OBLIGATION",
        entityId: obligationId,
        detailsJson: JSON.stringify({
          discount,
          concessionReason,
          netPayable,
          balanceAmount,
        }),
      },
    });

    return NextResponse.json({ success: true, obligation: updated });
  } catch (err: unknown) {
    console.error("Update obligation error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to apply discount / concession" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  if (
    user.role !== "ACCOUNTANT" &&
    user.role !== "PRINCIPAL" &&
    user.role !== "SUPER_ADMIN"
  ) {
    return NextResponse.json(
      {
        success: false,
        error: "Forbidden: Insufficient permissions to delete fee obligations",
      },
      { status: 403 }
    );
  }

  const tenantId = enforceTenantIsolation(user);
  const searchParams = req.nextUrl.searchParams;
  const obligationId = searchParams.get("id");

  if (!obligationId) {
    return NextResponse.json(
      { success: false, error: "Obligation ID is required" },
      { status: 400 }
    );
  }

  try {
    const obligation = await prisma.studentFeeObligation.findFirst({
      where: { id: obligationId, tenantId },
      include: {
        allocations: true,
        student: true,
      },
    });

    if (!obligation) {
      return NextResponse.json(
        { success: false, error: "Fee obligation not found" },
        { status: 404 }
      );
    }

    if (obligation.allocations.length > 0 || obligation.paidAmount > 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Cannot delete obligation with recorded payments. Void payments first.",
        },
        { status: 400 }
      );
    }

    await prisma.studentFeeObligation.delete({
      where: { id: obligationId },
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: "DELETE_FEE_OBLIGATION",
        entityType: "FEE_OBLIGATION",
        entityId: obligationId,
        detailsJson: JSON.stringify({
          deletedBy: user.name,
          studentName: obligation.student.name,
          feeMonth: obligation.feeMonth,
          baseAmount: obligation.baseAmount,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Fee obligation deleted successfully",
    });
  } catch (err: unknown) {
    console.error("Delete obligation error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to delete fee obligation" },
      { status: 500 }
    );
  }
}
