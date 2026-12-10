import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { autoApplyStudentCredits } from "@/lib/credits";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const searchParams = req.nextUrl.searchParams;

  const studentId = searchParams.get("studentId");
  const sessionId = searchParams.get("sessionId");
  const classId = searchParams.get("classId");
  const sectionId = searchParams.get("sectionId");
  const categoryId = searchParams.get("categoryId");
  const status = searchParams.get("status");
  const campaignId = searchParams.get("campaignId");
  const search = searchParams.get("search")?.trim();
  const includeCancelled = searchParams.get("includeCancelled") === "true";

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {
    tenantId,
    obligationType: "MANUAL_CHARGE",
    ...(!includeCancelled && { isCancelled: false }),
    ...(studentId && { studentId }),
    ...(sessionId && { sessionId }),
    ...(categoryId && { categoryId }),
    ...(campaignId && { campaignId }),
    ...(status && { status }),
  };

  if (classId || sectionId || search) {
    where.student = {
      ...(search && {
        OR: [
          { name: { contains: search } },
          { admissionNumber: { contains: search } },
          { mobile: { contains: search } },
        ],
      }),
      ...(classId || sectionId
        ? {
            enrollments: {
              some: {
                ...(classId && { classId }),
                ...(sectionId && { sectionId }),
                ...(sessionId && { sessionId }),
              },
            },
          }
        : {}),
    };
  }

  const charges = await prisma.studentFeeObligation.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      student: {
        include: {
          enrollments: {
            where: sessionId ? { sessionId } : undefined,
            include: { class: true, section: true },
            take: 1,
          },
        },
      },
      category: true,
      campaign: {
        select: { id: true, title: true, referenceNumber: true },
      },
      session: { select: { id: true, name: true } },
      allocations: {
        include: {
          payment: {
            select: { id: true, receiptNumber: true, paidAt: true, paymentMethod: true },
          },
        },
      },
      creditAllocations: {
        include: {
          credit: {
            select: { id: true, createdAt: true },
          },
        },
      },
    },
  });

  const totalExpected = charges
    .filter((c) => !c.isCancelled)
    .reduce((sum, c) => sum + c.netPayable, 0);
  const totalCollected = charges
    .filter((c) => !c.isCancelled)
    .reduce((sum, c) => sum + c.paidAmount, 0);
  const totalPending = charges
    .filter((c) => !c.isCancelled)
    .reduce((sum, c) => sum + c.balanceAmount, 0);
  const cancelledCount = charges.filter((c) => c.isCancelled).length;

  return NextResponse.json({
    success: true,
    charges,
    summary: {
      totalCount: charges.length,
      activeCount: charges.length - cancelledCount,
      cancelledCount,
      totalExpected,
      totalCollected,
      totalPending,
    },
  });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "fee:collect");
  if (errorResponse) return errorResponse;

  if (
    user.role !== "ACCOUNTANT" &&
    user.role !== "PRINCIPAL" &&
    user.role !== "SUPER_ADMIN"
  ) {
    return NextResponse.json(
      { success: false, error: "Forbidden: Only Principal or Accountant can add manual fee charges" },
      { status: 403 }
    );
  }

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const {
      studentId,
      sessionId,
      title,
      categoryId,
      amount,
      chargeType = "ONE_TIME",
      feeMonth,
      dueDate,
      description,
      referenceNumber,
      applyAdvanceCredit = true,
    } = body;

    if (!studentId) {
      return NextResponse.json(
        { success: false, error: "Student ID is required" },
        { status: 400 }
      );
    }

    if (!title || !title.trim()) {
      return NextResponse.json(
        { success: false, error: "Charge title is mandatory (e.g. Examination Fee, ID Card Replacement)" },
        { status: 400 }
      );
    }

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid charge amount greater than 0" },
        { status: 400 }
      );
    }

    // Resolve target session
    let targetSessionId = sessionId;
    if (!targetSessionId) {
      const activeSession = await prisma.academicSession.findFirst({
        where: { tenantId, isCurrent: true },
      });
      if (!activeSession) {
        return NextResponse.json(
          { success: false, error: "No active academic session found" },
          { status: 400 }
        );
      }
      targetSessionId = activeSession.id;
    }

    // Verify student belongs to this tenant and session
    const student = await prisma.student.findFirst({
      where: { id: studentId, tenantId, isDeleted: false },
      include: {
        enrollments: {
          where: { sessionId: targetSessionId },
          include: { class: true, section: true },
          take: 1,
        },
      },
    });

    if (!student) {
      return NextResponse.json(
        { success: false, error: "Student not found in this institution" },
        { status: 404 }
      );
    }

    const cleanTitle = title.trim();
    const cleanMonth = feeMonth ? String(feeMonth).trim() : null;

    // Duplicate Prevention Check:
    // If student already has an active, non-cancelled manual charge with the identical title and month in this session
    const duplicate = await prisma.studentFeeObligation.findFirst({
      where: {
        tenantId,
        studentId,
        sessionId: targetSessionId,
        obligationType: "MANUAL_CHARGE",
        chargeTitle: cleanTitle,
        feeMonth: cleanMonth,
        isCancelled: false,
      },
    });

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          error: `Duplicate charge detected: Student "${student.name}" already has an active charge for "${cleanTitle}"${cleanMonth ? ` (${cleanMonth})` : ""}.`,
        },
        { status: 409 }
      );
    }

    // Prepare metadata snapshot
    let categoryName = "Manual Charge";
    if (categoryId) {
      const cat = await prisma.feeCategory.findFirst({
        where: { id: categoryId, tenantId },
      });
      if (cat) categoryName = cat.name;
    }

    const itemsSnapshot = [
      {
        categoryName,
        assessedAmount: numAmount,
        frequency: chargeType,
        overrideType: "MANUAL_CHARGE",
        referenceNumber: referenceNumber?.trim() || null,
        description: description?.trim() || null,
      },
    ];

    const chargeDate = new Date();
    const parsedDueDate = dueDate ? new Date(dueDate) : null;

    // Create the manual charge obligation
    const newCharge = await prisma.$transaction(async (tx) => {
      const obligation = await tx.studentFeeObligation.create({
        data: {
          tenantId,
          studentId,
          sessionId: targetSessionId,
          structureId: null,
          obligationType: "MANUAL_CHARGE",
          chargeTitle: cleanTitle,
          chargeType: chargeType === "RECURRING" ? "RECURRING" : "ONE_TIME",
          categoryId: categoryId || null,
          referenceNumber: referenceNumber ? String(referenceNumber).trim() : null,
          dueDate: parsedDueDate,
          notes: description ? String(description).trim() : null,
          baseAmount: numAmount,
          discountAmount: 0,
          netPayable: numAmount,
          paidAmount: 0,
          balanceAmount: numAmount,
          transportAmount: 0,
          feeMonth: cleanMonth,
          status: "UNPAID",
          itemsJson: JSON.stringify(itemsSnapshot),
        },
        include: {
          student: true,
          category: true,
          session: true,
        },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: user.userId,
          action: "CREATE_MANUAL_CHARGE",
          entityType: "FEE_OBLIGATION",
          entityId: obligation.id,
          detailsJson: JSON.stringify({
            studentId,
            studentName: student.name,
            admissionNumber: student.admissionNumber,
            chargeTitle: cleanTitle,
            amount: numAmount,
            chargeType,
            feeMonth: cleanMonth,
            dueDate: parsedDueDate?.toISOString() || null,
            referenceNumber,
            description,
          }),
        },
      });

      // Advance credit auto-waterfall
      if (applyAdvanceCredit) {
        await autoApplyStudentCredits({
          tenantId,
          studentId,
          tx,
        });
      }

      // Re-fetch obligation to reflect any immediate credit allocations
      const finalObligation = await tx.studentFeeObligation.findUnique({
        where: { id: obligation.id },
        include: {
          student: true,
          category: true,
          session: true,
          creditAllocations: {
            include: { credit: true },
          },
        },
      });

      return finalObligation;
    });

    return NextResponse.json({
      success: true,
      message: `Manual charge "${cleanTitle}" of ₹${numAmount} added successfully.`,
      charge: newCharge,
    });
  } catch (err: any) {
    console.error("Create manual charge error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to create manual fee charge" },
      { status: 500 }
    );
  }
}
