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
  const paymentId = params.id;

  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, tenantId },
    include: {
      student: true,
      session: true,
      collectedBy: {
        select: { id: true, name: true, role: true },
      },
      allocations: {
        include: {
          obligation: {
            include: {
              structure: true,
            },
          },
        },
      },
      receipt: true,
    },
  });

  if (!payment) {
    return NextResponse.json(
      { success: false, error: "Payment not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, payment });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  // Only Accountant, Principal, or Super Admin can void/delete payments
  const { user, errorResponse } = await requireAuth(req, "fee:collect");
  if (errorResponse) return errorResponse;

  if (
    user.role !== "ACCOUNTANT" &&
    user.role !== "PRINCIPAL" &&
    user.role !== "SUPER_ADMIN"
  ) {
    return NextResponse.json(
      {
        success: false,
        error: "Forbidden: Only Accountants and Principals can void payment receipts.",
      },
      { status: 403 }
    );
  }

  const tenantId = enforceTenantIsolation(user);
  const paymentId = params.id;

  try {
    const payment = await prisma.payment.findFirst({
      where: { id: paymentId, tenantId },
      include: {
        student: true,
        receipt: true,
        allocations: {
          include: {
            obligation: true,
          },
        },
        advanceCredits: {
          include: {
            allocations: {
              include: {
                obligation: true,
              },
            },
          },
        },
      },
    });

    if (!payment) {
      return NextResponse.json(
        { success: false, error: "Payment transaction not found" },
        { status: 404 }
      );
    }

    // Atomically reverse payment allocations, credit allocations, restore obligation balances, delete receipt and payment
    await prisma.$transaction(async (tx) => {
      // 1. Reverse any advance credits originated by this payment and any allocations made from them
      for (const credit of payment.advanceCredits || []) {
        for (const credAlloc of credit.allocations || []) {
          const ob = credAlloc.obligation;
          const newPaid = Math.max(0, ob.paidAmount - credAlloc.allocatedAmount);
          const newBalance = Math.max(0, ob.netPayable - newPaid);
          const newStatus =
            newBalance <= 0
              ? "PAID"
              : newPaid > 0
              ? "PARTIAL"
              : "UNPAID";

          await tx.studentFeeObligation.update({
            where: { id: ob.id },
            data: {
              paidAmount: newPaid,
              balanceAmount: newBalance,
              status: newStatus,
            },
          });

          await tx.creditAllocation.delete({
            where: { id: credAlloc.id },
          });
        }

        await tx.studentCredit.delete({
          where: { id: credit.id },
        });
      }

      // 2. Reverse direct payment allocations to obligations
      for (const alloc of payment.allocations) {
        const ob = alloc.obligation;
        const newPaid = Math.max(0, ob.paidAmount - alloc.allocatedAmount);
        const newBalance = Math.max(0, ob.netPayable - newPaid);
        const newStatus =
          newBalance <= 0
            ? "PAID"
            : newPaid > 0
            ? "PARTIAL"
            : "UNPAID";

        await tx.studentFeeObligation.update({
          where: { id: ob.id },
          data: {
            paidAmount: newPaid,
            balanceAmount: newBalance,
            status: newStatus,
          },
        });
      }

      // Delete receipt
      if (payment.receipt) {
        await tx.receipt.delete({
          where: { id: payment.receipt.id },
        });
      }

      // Delete allocations
      await tx.paymentAllocation.deleteMany({
        where: { paymentId },
      });

      // Delete payment
      await tx.payment.delete({
        where: { id: paymentId },
      });
    });

    // Write audit log
    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: "VOID_PAYMENT",
        entityType: "PAYMENT",
        entityId: paymentId,
        detailsJson: JSON.stringify({
          voidedBy: user.name,
          role: user.role,
          receiptNumber: payment.receiptNumber,
          amount: payment.amount,
          studentName: payment.student.name,
          admissionNumber: payment.student.admissionNumber,
          feeMonth: payment.feeMonth,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Payment receipt ${payment.receiptNumber} successfully voided and student fee balance restored.`,
    });
  } catch (err: unknown) {
    console.error("Void payment error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to void payment transaction" },
      { status: 500 }
    );
  }
}
