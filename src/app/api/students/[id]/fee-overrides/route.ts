import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveStudentFeeAssessment } from "@/lib/feeOverrides";
import { generateStudentMonthlyFeeObligations } from "@/lib/monthlyFees";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "student:read");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const studentId = params.id;
  const searchParams = req.nextUrl.searchParams;
  let targetSessionId = searchParams.get("sessionId");

  const student = await prisma.student.findFirst({
    where: { id: studentId, tenantId },
    include: {
      enrollments: {
        where: { status: "ACTIVE" },
        include: { session: true, class: true, section: true },
        take: 1,
      },
    },
  });

  if (!student) {
    return NextResponse.json(
      { success: false, error: "Student not found" },
      { status: 404 }
    );
  }

  const activeEnrollment = student.enrollments[0];
  if (!targetSessionId && activeEnrollment) {
    targetSessionId = activeEnrollment.sessionId;
  }

  if (!targetSessionId || !activeEnrollment) {
    return NextResponse.json(
      { success: false, error: "Student has no active academic enrollment" },
      { status: 400 }
    );
  }

  const assessment = await resolveStudentFeeAssessment({
    tenantId,
    studentId,
    sessionId: targetSessionId,
    classId: activeEnrollment.classId,
  });

  const categories = await prisma.feeCategory.findMany({
    where: { tenantId },
    orderBy: { name: "asc" },
  });

  const rawOverrides = await prisma.studentFeeOverride.findMany({
    where: { tenantId, studentId, sessionId: targetSessionId },
    include: { category: true },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    success: true,
    student: {
      id: student.id,
      name: student.name,
      admissionNumber: student.admissionNumber,
      commuteMethod: student.commuteMethod,
      transportFee: student.transportFee,
      class: activeEnrollment.class,
      section: activeEnrollment.section,
      session: activeEnrollment.session,
    },
    assessment,
    rawOverrides,
    availableCategories: categories,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "fee:structure");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const studentId = params.id;

  try {
    const body = await req.json();
    const {
      sessionId,
      categoryId,
      overrideType = "CUSTOM_AMOUNT", // CUSTOM_AMOUNT, EXEMPTION, ADDITIONAL_FEE
      amount = 0,
      frequency = "MONTHLY",
      effectiveFrom,
      effectiveTo,
      reason,
    } = body;

    if (!categoryId || !sessionId) {
      return NextResponse.json(
        { success: false, error: "Fee category and academic session are required" },
        { status: 400 }
      );
    }

    // Verify student belongs to tenant
    const student = await prisma.student.findFirst({
      where: { id: studentId, tenantId },
      include: {
        enrollments: {
          where: { sessionId, status: "ACTIVE" },
          take: 1,
        },
      },
    });

    if (!student) {
      return NextResponse.json(
        { success: false, error: "Student not found" },
        { status: 404 }
      );
    }

    // Verify category belongs to tenant
    const category = await prisma.feeCategory.findFirst({
      where: { id: categoryId, tenantId },
    });

    if (!category) {
      return NextResponse.json(
        { success: false, error: "Fee category not found" },
        { status: 404 }
      );
    }

    const cleanAmount =
      overrideType === "EXEMPTION" ? 0 : Math.max(0, Number(amount) || 0);
    const parsedEffectiveFrom = effectiveFrom ? new Date(effectiveFrom) : new Date();
    const parsedEffectiveTo = effectiveTo ? new Date(effectiveTo) : null;

    // Check if an override already exists for this category and session
    const existing = await prisma.studentFeeOverride.findFirst({
      where: {
        tenantId,
        studentId,
        sessionId,
        categoryId,
      },
    });

    let overrideRecord;
    if (existing) {
      overrideRecord = await prisma.studentFeeOverride.update({
        where: { id: existing.id },
        data: {
          overrideType,
          amount: cleanAmount,
          frequency,
          effectiveFrom: parsedEffectiveFrom,
          effectiveTo: parsedEffectiveTo,
          reason: reason?.trim() || null,
          isActive: true,
        },
      });
    } else {
      overrideRecord = await prisma.studentFeeOverride.create({
        data: {
          tenantId,
          studentId,
          sessionId,
          categoryId,
          overrideType,
          amount: cleanAmount,
          frequency,
          effectiveFrom: parsedEffectiveFrom,
          effectiveTo: parsedEffectiveTo,
          reason: reason?.trim() || null,
          isActive: true,
        },
      });
    }

    // Log audit trail
    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: existing ? "FEE_OVERRIDE_UPDATE" : "FEE_OVERRIDE_CREATE",
        entityType: "StudentFeeOverride",
        entityId: overrideRecord.id,
        detailsJson: JSON.stringify({
          studentId,
          categoryName: category.name,
          overrideType,
          amount: cleanAmount,
          reason,
        }),
      },
    });

    // Re-sync student's future unpaid obligations with the latest overrides
    const activeEnrollment = student.enrollments[0];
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
      override: overrideRecord,
      assessment: updatedAssessment,
    });
  } catch (err: any) {
    console.error("Fee override error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to save fee override" },
      { status: 500 }
    );
  }
}
