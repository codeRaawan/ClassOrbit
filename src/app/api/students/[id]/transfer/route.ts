import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "class:manage");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const studentId = params.id;

  try {
    const body = await req.json();
    const { actionType, targetSessionId, targetClassId, targetSectionId, rollNumber } = body;

    const student = await prisma.student.findFirst({
      where: { id: studentId, tenantId },
    });
    if (!student) {
      return NextResponse.json(
        { success: false, error: "Student not found" },
        { status: 404 }
      );
    }

    if (actionType === "TRANSFER_SECTION") {
      // Transfer within same session
      if (!targetSectionId) {
        return NextResponse.json(
          { success: false, error: "Target Section ID required" },
          { status: 400 }
        );
      }

      const activeSession = await prisma.academicSession.findFirst({
        where: { tenantId, isCurrent: true },
      });
      if (!activeSession) {
        return NextResponse.json(
          { success: false, error: "Active academic session not found" },
          { status: 400 }
        );
      }

      const currentEnrollment = await prisma.studentEnrollment.findFirst({
        where: { tenantId, studentId, sessionId: activeSession.id },
      });
      if (!currentEnrollment) {
        return NextResponse.json(
          { success: false, error: "No active enrollment found in current session" },
          { status: 404 }
        );
      }

      const updated = await prisma.studentEnrollment.update({
        where: { id: currentEnrollment.id },
        data: {
          sectionId: targetSectionId,
          ...(rollNumber !== undefined && { rollNumber: rollNumber ? String(rollNumber).trim() : null }),
        },
        include: { section: true },
      });

      return NextResponse.json({
        success: true,
        message: `Student transferred to ${updated.section.name}`,
        enrollment: updated,
      });
    }

    if (actionType === "PROMOTE_CLASS") {
      // Promotion to new academic session and/or higher class
      if (!targetSessionId || !targetClassId || !targetSectionId) {
        return NextResponse.json(
          { success: false, error: "Target Session, Class and Section are required for promotion" },
          { status: 400 }
        );
      }

      // Check if student is already enrolled in target session
      const existingEnrollment = await prisma.studentEnrollment.findFirst({
        where: { tenantId, studentId, sessionId: targetSessionId },
      });

      if (existingEnrollment) {
        return NextResponse.json(
          {
            success: false,
            error: "Student is already enrolled in this target academic session",
          },
          { status: 409 }
        );
      }

      // Perform promotion atomically:
      // 1. Mark previous active enrollment as PROMOTED
      // 2. Insert new session enrollment
      // 3. Attach fee structure of new class if present
      const promotionResult = await prisma.$transaction(async (tx) => {
        // Mark past enrollments
        await tx.studentEnrollment.updateMany({
          where: { tenantId, studentId, status: "ACTIVE" },
          data: { status: "PROMOTED" },
        });

        // Create new enrollment
        const newEnrollment = await tx.studentEnrollment.create({
          data: {
            tenantId,
            studentId,
            sessionId: targetSessionId,
            classId: targetClassId,
            sectionId: targetSectionId,
            rollNumber: rollNumber ? String(rollNumber).trim() : null,
            status: "ACTIVE",
          },
          include: {
            class: true,
            section: true,
            session: true,
          },
        });

        // Check fee structure for target class
        const structure = await tx.feeStructure.findFirst({
          where: { tenantId, classId: targetClassId, sessionId: targetSessionId },
        });

        if (structure) {
          await tx.studentFeeObligation.create({
            data: {
              tenantId,
              studentId,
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

        return newEnrollment;
      });

      return NextResponse.json({
        success: true,
        message: `Student promoted to ${promotionResult.class.name} (${promotionResult.session.name})`,
        enrollment: promotionResult,
      });
    }

    return NextResponse.json(
      { success: false, error: "Invalid actionType. Must be TRANSFER_SECTION or PROMOTE_CLASS" },
      { status: 400 }
    );
  } catch (err: unknown) {
    console.error("Transfer/Promotion error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to process transfer or promotion" },
      { status: 500 }
    );
  }
}
