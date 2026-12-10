import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { autoApplyStudentCredits } from "@/lib/credits";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const searchParams = req.nextUrl.searchParams;

  const sessionId = searchParams.get("sessionId");
  const classId = searchParams.get("classId");
  const sectionId = searchParams.get("sectionId");
  const title = searchParams.get("title")?.trim();
  const feeMonth = searchParams.get("feeMonth")?.trim();

  if (!classId) {
    return NextResponse.json(
      { success: false, error: "Class ID is required to preview students" },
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

  // Find all enrolled active students in this class/section
  const enrollments = await prisma.studentEnrollment.findMany({
    where: {
      tenantId,
      sessionId: targetSessionId,
      classId,
      ...(sectionId && { sectionId }),
      status: "ACTIVE",
      student: { isDeleted: false, status: "ACTIVE" },
    },
    include: {
      student: true,
      class: true,
      section: true,
    },
    orderBy: [
      { section: { name: "asc" } },
      { rollNumber: "asc" },
      { student: { name: "asc" } },
    ],
  });

  // Check which students already have this charge (if title is provided)
  const existingChargesMap = new Map<string, string>();
  if (title) {
    const existing = await prisma.studentFeeObligation.findMany({
      where: {
        tenantId,
        sessionId: targetSessionId,
        obligationType: "MANUAL_CHARGE",
        chargeTitle: title,
        feeMonth: feeMonth || null,
        isCancelled: false,
        studentId: { in: enrollments.map((e) => e.studentId) },
      },
      select: { studentId: true, id: true },
    });
    for (const ex of existing) {
      existingChargesMap.set(ex.studentId, ex.id);
    }
  }

  const studentsList = enrollments.map((en) => {
    const alreadyCharged = existingChargesMap.has(en.studentId);
    return {
      studentId: en.student.id,
      name: en.student.name,
      admissionNumber: en.student.admissionNumber,
      rollNumber: en.rollNumber || "—",
      className: en.class.name,
      sectionName: en.section.name,
      fatherName: en.student.fatherName,
      alreadyCharged,
      existingObligationId: existingChargesMap.get(en.studentId) || null,
    };
  });

  const eligibleCount = studentsList.filter((s) => !s.alreadyCharged).length;
  const alreadyChargedCount = studentsList.filter((s) => s.alreadyCharged).length;

  return NextResponse.json({
    success: true,
    totalEnrolled: studentsList.length,
    eligibleCount,
    alreadyChargedCount,
    students: studentsList,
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
      { success: false, error: "Forbidden: Only Principal or Accountant can apply bulk fee charges" },
      { status: 403 }
    );
  }

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const {
      sessionId,
      classId,
      sectionId,
      studentIds, // optional explicit selection
      excludedStudentIds = [],
      title,
      categoryId,
      amount,
      chargeType = "ONE_TIME",
      feeMonth,
      dueDate,
      description,
      referenceNumber,
    } = body;

    if (!title || !title.trim()) {
      return NextResponse.json(
        { success: false, error: "Bulk charge campaign title is mandatory" },
        { status: 400 }
      );
    }

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json(
        { success: false, error: "Please provide a valid charge amount greater than 0" },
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

    // Determine target students
    const excludedSet = new Set(Array.isArray(excludedStudentIds) ? excludedStudentIds : []);

    let targetEnrollments: any[] = [];
    if (Array.isArray(studentIds) && studentIds.length > 0) {
      targetEnrollments = await prisma.studentEnrollment.findMany({
        where: {
          tenantId,
          sessionId: targetSessionId,
          studentId: { in: studentIds },
          status: "ACTIVE",
          student: { isDeleted: false, status: "ACTIVE" },
        },
        include: {
          student: true,
          class: true,
          section: true,
        },
      });
    } else if (classId) {
      targetEnrollments = await prisma.studentEnrollment.findMany({
        where: {
          tenantId,
          sessionId: targetSessionId,
          classId,
          ...(sectionId && { sectionId }),
          status: "ACTIVE",
          student: { isDeleted: false, status: "ACTIVE" },
        },
        include: {
          student: true,
          class: true,
          section: true,
        },
      });
    } else {
      return NextResponse.json(
        { success: false, error: "Please select a target Class or provide student IDs" },
        { status: 400 }
      );
    }

    // Filter out exclusions
    const activeEligibleEnrollments = targetEnrollments.filter(
      (en) => !excludedSet.has(en.studentId)
    );

    if (activeEligibleEnrollments.length === 0) {
      return NextResponse.json(
        { success: false, error: "No eligible active students selected for this charge" },
        { status: 400 }
      );
    }

    const cleanTitle = title.trim();
    const cleanMonth = feeMonth ? String(feeMonth).trim() : null;
    const parsedDueDate = dueDate ? new Date(dueDate) : null;

    let categoryName = "Manual Charge";
    if (categoryId) {
      const cat = await prisma.feeCategory.findFirst({
        where: { id: categoryId, tenantId },
      });
      if (cat) categoryName = cat.name;
    }

    const itemsSnapshot = JSON.stringify([
      {
        categoryName,
        assessedAmount: numAmount,
        frequency: chargeType,
        overrideType: "BULK_CHARGE",
        referenceNumber: referenceNumber?.trim() || null,
        description: description?.trim() || null,
      },
    ]);

    // Check existing charges for duplicate prevention across eligible students
    const existingCharges = await prisma.studentFeeObligation.findMany({
      where: {
        tenantId,
        sessionId: targetSessionId,
        obligationType: "MANUAL_CHARGE",
        chargeTitle: cleanTitle,
        feeMonth: cleanMonth,
        isCancelled: false,
        studentId: { in: activeEligibleEnrollments.map((e) => e.studentId) },
      },
      select: { studentId: true, id: true },
    });
    const duplicateStudentIdSet = new Set(existingCharges.map((c) => c.studentId));

    // Execute atomic batch processing
    const results = await prisma.$transaction(async (tx) => {
      // 1. Create Campaign record
      const campaign = await tx.bulkFeeAdjustment.create({
        data: {
          tenantId,
          sessionId: targetSessionId,
          classId: classId || null,
          sectionId: sectionId || null,
          title: cleanTitle,
          categoryId: categoryId || null,
          amount: numAmount,
          chargeType,
          feeMonth: cleanMonth,
          dueDate: parsedDueDate,
          description: description?.trim() || null,
          referenceNumber: referenceNumber?.trim() || null,
          targetCount: activeEligibleEnrollments.length,
          appliedCount: 0,
          skippedCount: 0,
          failedCount: 0,
          totalExpectedAmount: 0,
          createdByUserId: user.userId,
        },
      });

      const successfulRecords: any[] = [];
      const skippedRecords: any[] = [];
      const failedRecords: any[] = [];

      for (const en of activeEligibleEnrollments) {
        const student = en.student;

        // Duplicate check: skip if student already received this charge
        if (duplicateStudentIdSet.has(student.id)) {
          skippedRecords.push({
            studentId: student.id,
            admissionNumber: student.admissionNumber,
            studentName: student.name,
            className: en.class?.name || "N/A",
            sectionName: en.section?.name || "N/A",
            status: "SKIPPED",
            reason: `Duplicate charge already exists for "${cleanTitle}"${cleanMonth ? ` (${cleanMonth})` : ""}`,
          });
          continue;
        }

        try {
          // Create StudentFeeObligation
          const ob = await tx.studentFeeObligation.create({
            data: {
              tenantId,
              studentId: student.id,
              sessionId: targetSessionId,
              structureId: null,
              obligationType: "MANUAL_CHARGE",
              chargeTitle: cleanTitle,
              chargeType,
              categoryId: categoryId || null,
              referenceNumber: referenceNumber?.trim() || null,
              dueDate: parsedDueDate,
              notes: description?.trim() || null,
              campaignId: campaign.id,
              baseAmount: numAmount,
              discountAmount: 0,
              netPayable: numAmount,
              paidAmount: 0,
              balanceAmount: numAmount,
              transportAmount: 0,
              feeMonth: cleanMonth,
              status: "UNPAID",
              itemsJson: itemsSnapshot,
            },
          });

          // Auto-apply advance credits if student has existing unused advance credit
          await autoApplyStudentCredits({
            tenantId,
            studentId: student.id,
            tx,
          });

          successfulRecords.push({
            studentId: student.id,
            admissionNumber: student.admissionNumber,
            studentName: student.name,
            className: en.class?.name || "N/A",
            sectionName: en.section?.name || "N/A",
            amount: numAmount,
            status: "SUCCESS",
            obligationId: ob.id,
          });
        } catch (studentErr: any) {
          failedRecords.push({
            studentId: student.id,
            admissionNumber: student.admissionNumber,
            studentName: student.name,
            className: en.class?.name || "N/A",
            sectionName: en.section?.name || "N/A",
            status: "FAILED",
            reason: studentErr.message || "Database write error",
          });
        }
      }

      const totalAppliedAmount = successfulRecords.length * numAmount;
      const allAuditRecords = [...successfulRecords, ...skippedRecords, ...failedRecords];

      // Update Campaign stats with complete audit snapshot
      const updatedCampaign = await tx.bulkFeeAdjustment.update({
        where: { id: campaign.id },
        data: {
          appliedCount: successfulRecords.length,
          skippedCount: skippedRecords.length,
          failedCount: failedRecords.length,
          totalExpectedAmount: totalAppliedAmount,
          resultsJson: JSON.stringify(allAuditRecords),
        },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: user.userId,
          action: "CREATE_BULK_FEE_CHARGE",
          entityType: "BULK_FEE_ADJUSTMENT",
          entityId: campaign.id,
          detailsJson: JSON.stringify({
            campaignId: campaign.id,
            title: cleanTitle,
            amount: numAmount,
            chargeType,
            feeMonth: cleanMonth,
            targetCount: activeEligibleEnrollments.length,
            appliedCount: successfulRecords.length,
            skippedCount: skippedRecords.length,
            failedCount: failedRecords.length,
            totalAppliedAmount,
          }),
        },
      });

      return {
        campaign: updatedCampaign,
        successful: successfulRecords,
        skipped: skippedRecords,
        failed: failedRecords,
      };
    });

    return NextResponse.json({
      success: true,
      message: `Bulk charge applied: ${results.successful.length} students charged (₹${results.successful.length * numAmount}), ${results.skipped.length} skipped, ${results.failed.length} failed.`,
      campaign: results.campaign,
      summary: {
        totalTarget: activeEligibleEnrollments.length,
        appliedCount: results.successful.length,
        skippedCount: results.skipped.length,
        failedCount: results.failed.length,
        totalExpectedAmount: results.successful.length * numAmount,
      },
      successful: results.successful,
      skipped: results.skipped,
      failed: results.failed,
    });
  } catch (err: any) {
    console.error("Bulk charge error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to execute bulk fee adjustment" },
      { status: 500 }
    );
  }
}
