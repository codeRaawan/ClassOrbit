import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const chargeId = params.id;

  const charge = await prisma.studentFeeObligation.findFirst({
    where: { id: chargeId, tenantId, obligationType: "MANUAL_CHARGE" },
    include: {
      student: {
        include: {
          enrollments: {
            include: { class: true, section: true },
            take: 1,
          },
        },
      },
      category: true,
      session: true,
      campaign: true,
      allocations: {
        include: { payment: true },
      },
      creditAllocations: {
        include: { credit: true },
      },
    },
  });

  if (!charge) {
    return NextResponse.json(
      { success: false, error: "Manual fee charge not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, charge });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "fee:collect");
  if (errorResponse) return errorResponse;

  if (
    user.role !== "ACCOUNTANT" &&
    user.role !== "PRINCIPAL" &&
    user.role !== "SUPER_ADMIN"
  ) {
    return NextResponse.json(
      { success: false, error: "Forbidden: Only Principal or Accountant can modify manual fee charges" },
      { status: 403 }
    );
  }

  const tenantId = enforceTenantIsolation(user);
  const chargeId = params.id;

  try {
    const charge = await prisma.studentFeeObligation.findFirst({
      where: { id: chargeId, tenantId, obligationType: "MANUAL_CHARGE" },
      include: { allocations: true, creditAllocations: true, student: true },
    });

    if (!charge) {
      return NextResponse.json(
        { success: false, error: "Manual fee charge not found" },
        { status: 404 }
      );
    }

    if (charge.isCancelled) {
      return NextResponse.json(
        { success: false, error: "Cannot modify a cancelled fee charge" },
        { status: 400 }
      );
    }

    // Protection: If payment or credit has already been allocated, reject modification
    if (charge.paidAmount > 0 || charge.allocations.length > 0 || charge.creditAllocations.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Cannot modify a charge that has already received payments or credit allocations (Paid: ₹${charge.paidAmount}). Please void/reverse the payment receipts first before making corrections.`,
        },
        { status: 400 }
      );
    }

    const body = await req.json();
    const { title, amount, dueDate, notes, feeMonth, correctionReason } = body;

    if (!correctionReason || !correctionReason.trim()) {
      return NextResponse.json(
        { success: false, error: "Please provide a mandatory reason for correcting this fee charge" },
        { status: 400 }
      );
    }

    const newAmount = amount !== undefined ? Number(amount) : charge.baseAmount;
    if (isNaN(newAmount) || newAmount <= 0) {
      return NextResponse.json(
        { success: false, error: "Charge amount must be a positive number" },
        { status: 400 }
      );
    }

    const newTitle = title !== undefined ? String(title).trim() : charge.chargeTitle;
    const newDueDate = dueDate !== undefined ? (dueDate ? new Date(dueDate) : null) : charge.dueDate;
    const newNotes = notes !== undefined ? String(notes).trim() : charge.notes;
    const newFeeMonth = feeMonth !== undefined ? String(feeMonth).trim() : charge.feeMonth;

    const oldValues = {
      title: charge.chargeTitle,
      amount: charge.baseAmount,
      dueDate: charge.dueDate,
      feeMonth: charge.feeMonth,
      notes: charge.notes,
    };

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.studentFeeObligation.update({
        where: { id: chargeId },
        data: {
          chargeTitle: newTitle,
          baseAmount: newAmount,
          netPayable: newAmount,
          balanceAmount: newAmount,
          dueDate: newDueDate,
          feeMonth: newFeeMonth,
          notes: newNotes,
        },
        include: {
          student: true,
          category: true,
          session: true,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          userId: user.userId,
          action: "CORRECT_MANUAL_CHARGE",
          entityType: "FEE_OBLIGATION",
          entityId: chargeId,
          detailsJson: JSON.stringify({
            studentId: charge.studentId,
            studentName: charge.student.name,
            correctionReason: correctionReason.trim(),
            oldValues,
            newValues: {
              title: newTitle,
              amount: newAmount,
              dueDate: newDueDate?.toISOString() || null,
              feeMonth: newFeeMonth,
              notes: newNotes,
            },
          }),
        },
      });

      return result;
    });

    return NextResponse.json({
      success: true,
      message: "Manual charge corrected successfully",
      charge: updated,
    });
  } catch (err: any) {
    console.error("Update manual charge error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update manual charge" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "fee:collect");
  if (errorResponse) return errorResponse;

  if (
    user.role !== "ACCOUNTANT" &&
    user.role !== "PRINCIPAL" &&
    user.role !== "SUPER_ADMIN"
  ) {
    return NextResponse.json(
      { success: false, error: "Forbidden: Only Principal or Accountant can cancel manual fee charges" },
      { status: 403 }
    );
  }

  const tenantId = enforceTenantIsolation(user);
  const chargeId = params.id;

  try {
    const charge = await prisma.studentFeeObligation.findFirst({
      where: { id: chargeId, tenantId, obligationType: "MANUAL_CHARGE" },
      include: { allocations: true, creditAllocations: true, student: true },
    });

    if (!charge) {
      return NextResponse.json(
        { success: false, error: "Manual fee charge not found" },
        { status: 404 }
      );
    }

    if (charge.isCancelled) {
      return NextResponse.json(
        { success: false, error: "Charge is already cancelled" },
        { status: 400 }
      );
    }

    // Protection: NEVER delete/cancel a charge that has received payment
    if (charge.paidAmount > 0 || charge.allocations.length > 0 || charge.creditAllocations.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Cannot cancel a charge that has already received payments or credit allocations (Paid: ₹${charge.paidAmount}). Please void/reverse the payment receipts first.`,
        },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const reason = body?.reason || req.nextUrl.searchParams.get("reason");

    if (!reason || !String(reason).trim()) {
      return NextResponse.json(
        { success: false, error: "A mandatory cancellation reason is required" },
        { status: 400 }
      );
    }

    const cleanReason = String(reason).trim();

    await prisma.$transaction(async (tx) => {
      await tx.studentFeeObligation.update({
        where: { id: chargeId },
        data: {
          isCancelled: true,
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancellationReason: cleanReason,
          cancelledByUserId: user.userId,
          netPayable: 0,
          balanceAmount: 0,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          userId: user.userId,
          action: "CANCEL_MANUAL_CHARGE",
          entityType: "FEE_OBLIGATION",
          entityId: chargeId,
          detailsJson: JSON.stringify({
            studentId: charge.studentId,
            studentName: charge.student.name,
            chargeTitle: charge.chargeTitle,
            originalAmount: charge.baseAmount,
            feeMonth: charge.feeMonth,
            cancellationReason: cleanReason,
            cancelledBy: user.name,
          }),
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: `Charge "${charge.chargeTitle}" cancelled successfully.`,
    });
  } catch (err: any) {
    console.error("Cancel manual charge error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to cancel manual charge" },
      { status: 500 }
    );
  }
}
