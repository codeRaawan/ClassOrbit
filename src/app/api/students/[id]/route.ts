import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatPhoneValue } from "@/lib/excel";
import { updateStudentMonthlyTransportFee } from "@/lib/monthlyFees";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "student:read");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const studentId = params.id;

  const student = await prisma.student.findFirst({
    where: { id: studentId, tenantId },
    include: {
      enrollments: {
        orderBy: { createdAt: "desc" },
        include: {
          session: true,
          class: true,
          section: true,
        },
      },
      obligations: {
        where: { isCancelled: false },
        orderBy: { createdAt: "desc" },
        include: {
          session: true,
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
        },
      },
      payments: {
        orderBy: { paidAt: "desc" },
        include: {
          receipt: true,
          collectedBy: {
            select: { name: true, role: true },
          },
        },
      },
      advanceCredits: {
        orderBy: { createdAt: "desc" },
        include: {
          allocations: {
            include: { obligation: true },
          },
        },
      },
      feeOverrides: {
        where: { isActive: true },
        include: { category: true },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!student) {
    return NextResponse.json(
      { success: false, error: "Student record not found" },
      { status: 404 }
    );
  }

  const availableCredit = (student.advanceCredits || [])
    .filter((c: any) => c.status === "ACTIVE")
    .reduce((sum: number, c: any) => sum + (c.balanceAmount || 0), 0);

  return NextResponse.json({
    success: true,
    student: {
      ...student,
      availableCredit: Math.max(0, availableCredit),
    },
  });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "student:write");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const studentId = params.id;

  try {
    const body = await req.json();
    const {
      name,
      fatherName,
      motherName,
      dob,
      gender,
      mobile,
      address,
      commuteMethod,
      transportStop,
      transportFee,
      avatarUrl,
      status,
      // Optional enrollment updates
      rollNumber,
      sectionId,
    } = body;

    const existing = await prisma.student.findFirst({
      where: { id: studentId, tenantId },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Student not found" },
        { status: 404 }
      );
    }

    const cleanMobile = mobile ? formatPhoneValue(mobile) : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      const s = await tx.student.update({
        where: { id: studentId },
        data: {
          ...(name && { name: name.trim() }),
          ...(fatherName && { fatherName: fatherName.trim() }),
          motherName: motherName !== undefined ? (motherName ? motherName.trim() : null) : undefined,
          dob: dob !== undefined ? (dob ? new Date(dob) : null) : undefined,
          gender: gender !== undefined ? gender : undefined,
          avatarUrl: avatarUrl !== undefined ? (avatarUrl ? avatarUrl.trim() : null) : undefined,
          ...(cleanMobile && { mobile: cleanMobile }),
          ...(address && { address: address.trim() }),
          ...(commuteMethod !== undefined && { commuteMethod }),
          ...(transportStop !== undefined && { transportStop: transportStop ? String(transportStop).trim() : null }),
          ...(transportFee !== undefined && { transportFee: Number(transportFee) || 0 }),
          ...(status && { status }),
        },
      });

      // If updating rollNumber or section for the active session enrollment
      if (rollNumber !== undefined || sectionId) {
        const curSession = await tx.academicSession.findFirst({
          where: { tenantId, isCurrent: true },
        });

        if (curSession) {
          await tx.studentEnrollment.updateMany({
            where: {
              studentId,
              sessionId: curSession.id,
              tenantId,
            },
            data: {
              ...(rollNumber !== undefined && { rollNumber: rollNumber ? String(rollNumber).trim() : null }),
              ...(sectionId && { sectionId }),
            },
          });
        }
      }

      // If updating commuteMethod or transportFee, update all unpaid monthly fee obligations automatically
      if (commuteMethod !== undefined || transportFee !== undefined) {
        const curSession = await tx.academicSession.findFirst({
          where: { tenantId, isCurrent: true },
        });
        if (curSession) {
          await updateStudentMonthlyTransportFee({
            tenantId,
            studentId,
            sessionId: curSession.id,
            commuteMethod: s.commuteMethod,
            transportFee: s.transportFee || 0,
            tx,
          });
        }
      }

      return s;
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: "UPDATE",
        entityType: "STUDENT",
        entityId: studentId,
        detailsJson: JSON.stringify(body),
      },
    });

    return NextResponse.json({ success: true, student: updated });
  } catch (err: unknown) {
    console.error("Update student error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update student" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "student:write");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const studentId = params.id;

  const student = await prisma.student.findFirst({
    where: { id: studentId, tenantId },
  });

  if (!student) {
    return NextResponse.json(
      { success: false, error: "Student not found" },
      { status: 404 }
    );
  }

  const url = new URL(req.url);
  const force = url.searchParams.get("force") === "true";

  // Check if student has recorded payments
  const paymentCount = await prisma.payment.count({
    where: { studentId, tenantId },
  });

  if (paymentCount === 0 || force) {
    // Completely hard-delete student & cascade clean up related records
    await prisma.$transaction(async (tx) => {
      // 1. Delete receipts for any payments
      await tx.receipt.deleteMany({
        where: { payment: { studentId, tenantId } },
      });
      // 2. Delete payment allocations
      await tx.paymentAllocation.deleteMany({
        where: { obligation: { studentId } },
      });
      // 3. Delete payments
      await tx.payment.deleteMany({
        where: { studentId, tenantId },
      });
      // 4. Delete fee obligations
      await tx.studentFeeObligation.deleteMany({
        where: { studentId, tenantId },
      });
      // 5. Delete enrollments
      await tx.studentEnrollment.deleteMany({
        where: { studentId, tenantId },
      });
      // 6. Delete user account if one was created specifically for this student
      if (student.userId) {
        await tx.user.deleteMany({
          where: { id: student.userId, tenantId, role: "STUDENT" },
        });
      }
      // 7. Delete student record
      await tx.student.delete({
        where: { id: studentId },
      });
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: "DELETE",
        entityType: "STUDENT",
        entityId: studentId,
        detailsJson: JSON.stringify({
          deletedBy: user.name,
          admissionNumber: student.admissionNumber,
          name: student.name,
          hadPayments: paymentCount > 0,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Student and associated records deleted permanently",
    });
  } else {
    // Soft-archive student: preserves historical accounting ledger
    const archived = await prisma.student.update({
      where: { id: studentId },
      data: {
        status: "DELETED",
        isDeleted: true,
        deletedAt: new Date(),
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: "ARCHIVE",
        entityType: "STUDENT",
        entityId: studentId,
        detailsJson: JSON.stringify({
          archivedBy: user.name,
          admissionNumber: student.admissionNumber,
          name: student.name,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Student marked as deleted/archived",
      student: archived,
    });
  }
}
