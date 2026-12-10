import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ACADEMIC_MONTHS } from "@/lib/utils";
import { getStudentCreditSummary } from "@/lib/credits";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "fee:read_all");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const searchParams = req.nextUrl.searchParams;

  const studentId = searchParams.get("studentId");
  const sessionId = searchParams.get("sessionId");
  const limit = parseInt(searchParams.get("limit") || "50", 10);

  const payments = await prisma.payment.findMany({
    where: {
      tenantId,
      ...(studentId && { studentId }),
      ...(sessionId && { sessionId }),
    },
    orderBy: { paidAt: "desc" },
    take: limit,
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
      collectedBy: {
        select: { name: true, role: true },
      },
      receipt: true,
      allocations: {
        include: {
          obligation: {
            include: { structure: true },
          },
        },
      },
      advanceCredits: true,
    },
  });

  return NextResponse.json({ success: true, payments });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "fee:collect");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const {
      studentId,
      sessionId,
      receiptNumber,
      feeMonth,
      amount,
      paymentMethod,
      transactionRef,
      notes,
      obligationId,
      allocations: inputAllocations,
      applyCreditAmount = 0,
      autoAllocate = true,
    } = body;

    const payAmount = Math.max(0, Number(amount) || 0);
    const creditToApply = Math.max(0, Number(applyCreditAmount) || 0);

    if (!studentId) {
      return NextResponse.json(
        { success: false, error: "Student ID is required" },
        { status: 400 }
      );
    }

    if (payAmount <= 0 && creditToApply <= 0) {
      return NextResponse.json(
        { success: false, error: "Please provide a valid payment amount or advance credit to apply" },
        { status: 400 }
      );
    }

    const cleanReceiptNumber = receiptNumber ? String(receiptNumber).trim() : "";
    if (payAmount > 0) {
      if (!cleanReceiptNumber) {
        return NextResponse.json(
          {
            success: false,
            error: "Receipt Number is mandatory. Please enter the physical receipt book serial number.",
          },
          { status: 400 }
        );
      }
      if (!paymentMethod) {
        return NextResponse.json(
          { success: false, error: "Payment method is required for cash/bank collection" },
          { status: 400 }
        );
      }

      // Check duplicate receipt number within tenant
      const existingReceipt = await prisma.receipt.findFirst({
        where: { tenantId, receiptNumber: cleanReceiptNumber },
      });
      if (existingReceipt) {
        return NextResponse.json(
          {
            success: false,
            error: `Receipt Number '${cleanReceiptNumber}' has already been issued in this school. Please enter a unique receipt number.`,
          },
          { status: 409 }
        );
      }
    }

    // Resolve active session
    let targetSessionId = sessionId;
    if (!targetSessionId) {
      const cur = await prisma.academicSession.findFirst({
        where: { tenantId, isCurrent: true },
      });
      if (!cur) {
        return NextResponse.json(
          { success: false, error: "No active academic session found" },
          { status: 400 }
        );
      }
      targetSessionId = cur.id;
    }

    // Verify student belongs to tenant
    const student = await prisma.student.findFirst({
      where: { id: studentId, tenantId },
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

    // Check available advance credit if credit application is requested
    if (creditToApply > 0) {
      const creditSummary = await getStudentCreditSummary(tenantId, studentId);
      if (creditSummary.availableCredit < creditToApply) {
        return NextResponse.json(
          {
            success: false,
            error: `Requested credit (₹${creditToApply}) exceeds available credit (₹${creditSummary.availableCredit})`,
          },
          { status: 400 }
        );
      }
    }

    // Fetch student's unpaid / partial obligations in chronological order
    const allObligations = await prisma.studentFeeObligation.findMany({
      where: {
        tenantId,
        studentId,
        sessionId: targetSessionId,
        isCancelled: false,
      },
      include: { structure: true, category: true },
    });

    // Sort chronologically by academic calendar (April -> March), then by dueDate / createdAt
    allObligations.sort((a, b) => {
      const idxA = a.feeMonth ? ACADEMIC_MONTHS.indexOf(a.feeMonth as any) : -1;
      const idxB = b.feeMonth ? ACADEMIC_MONTHS.indexOf(b.feeMonth as any) : -1;
      if (idxA !== -1 && idxB !== -1) {
        return idxA - idxB;
      }
      const timeA = a.dueDate ? new Date(a.dueDate).getTime() : new Date(a.createdAt).getTime();
      const timeB = b.dueDate ? new Date(b.dueDate).getTime() : new Date(b.createdAt).getTime();
      return timeA - timeB;
    });

    // Build allocation plan across obligations
    interface AllocationPlanItem {
      obligation: typeof allObligations[0];
      allocatedTotal: number;
    }
    const allocationPlan: AllocationPlanItem[] = [];

    // Case A: Explicit single obligationId legacy fallback
    if (obligationId && (!inputAllocations || inputAllocations.length === 0)) {
      const targetOb = allObligations.find((o) => o.id === obligationId);
      if (!targetOb) {
        return NextResponse.json(
          { success: false, error: "Selected fee obligation not found" },
          { status: 404 }
        );
      }
      const totalFunds = payAmount + creditToApply;
      const allocAmount = Math.min(totalFunds, targetOb.balanceAmount);
      allocationPlan.push({ obligation: targetOb, allocatedTotal: allocAmount });
    }
    // Case B: Explicit allocations array provided from UI
    else if (Array.isArray(inputAllocations) && inputAllocations.length > 0) {
      for (const item of inputAllocations) {
        const itemAmount = Math.max(0, Number(item.amount) || 0);
        if (itemAmount <= 0) continue;

        const targetOb = allObligations.find((o) => o.id === item.obligationId);
        if (!targetOb) {
          return NextResponse.json(
            { success: false, error: `Obligation ${item.obligationId} not found` },
            { status: 404 }
          );
        }
        if (itemAmount > targetOb.balanceAmount) {
          return NextResponse.json(
            {
              success: false,
              error: `Allocated amount (₹${itemAmount}) for ${targetOb.feeMonth || "month"} exceeds remaining balance (₹${targetOb.balanceAmount})`,
            },
            { status: 400 }
          );
        }
        allocationPlan.push({ obligation: targetOb, allocatedTotal: itemAmount });
      }
    }
    // Case C: Automatic Oldest-Due-First Allocation
    else {
      let remainingToAllocate = payAmount + creditToApply;
      for (const ob of allObligations) {
        if (remainingToAllocate <= 0) break;
        if (ob.balanceAmount <= 0) continue;

        const allocAmount = Math.min(remainingToAllocate, ob.balanceAmount);
        allocationPlan.push({ obligation: ob, allocatedTotal: allocAmount });
        remainingToAllocate -= allocAmount;
      }
    }

    const totalAllocatedToObligations = allocationPlan.reduce(
      (sum, p) => sum + p.allocatedTotal,
      0
    );

    // Existing credit is utilized first towards obligations
    const creditActuallyUtilized = Math.min(creditToApply, totalAllocatedToObligations);
    // Cash needed to cover obligations after credit
    const cashForObligations = Math.min(payAmount, totalAllocatedToObligations - creditActuallyUtilized);
    // Excess cash becomes newly created Advance Credit
    const excessCashAdvance = Math.max(0, payAmount - cashForObligations);

    // Validate that payment amount is not less than requested manual cash allocations
    if (payAmount < cashForObligations) {
      return NextResponse.json(
        {
          success: false,
          error: `Payment amount (₹${payAmount}) plus applied credit is insufficient for the specified allocations (₹${totalAllocatedToObligations})`,
        },
        { status: 400 }
      );
    }

    // Execute atomic transaction
    const result = await prisma.$transaction(async (tx) => {
      let creditPoolRemaining = creditActuallyUtilized;
      const recordedPaymentAllocations: { obligationId: string; amount: number }[] = [];
      const recordedCreditAllocations: { creditId: string; obligationId: string; amount: number }[] = [];
      const obligationUpdates: {
        feeMonth: string | null;
        allocated: number;
        cashPortion: number;
        creditPortion: number;
        previousBalance: number;
        remainingBalance: number;
      }[] = [];

      // 1. Process allocations for each obligation in the plan
      for (const planItem of allocationPlan) {
        const ob = planItem.obligation;
        const totalAlloc = planItem.allocatedTotal;

        // How much of this obligation is paid by credit vs cash
        const fromCredit = Math.min(creditPoolRemaining, totalAlloc);
        const fromCash = totalAlloc - fromCredit;
        creditPoolRemaining -= fromCredit;

        const previousBalance = ob.balanceAmount;
        const newPaid = ob.paidAmount + totalAlloc;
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

        obligationUpdates.push({
          feeMonth: ob.feeMonth,
          allocated: totalAlloc,
          cashPortion: fromCash,
          creditPortion: fromCredit,
          previousBalance,
          remainingBalance: newBalance,
        });

        if (fromCash > 0) {
          recordedPaymentAllocations.push({
            obligationId: ob.id,
            amount: fromCash,
          });
        }

        if (fromCredit > 0) {
          // Find student's active credits FIFO
          const activeCredits = await tx.studentCredit.findMany({
            where: { tenantId, studentId, status: "ACTIVE", balanceAmount: { gt: 0 } },
            orderBy: { createdAt: "asc" },
          });

          let obCreditNeeded = fromCredit;
          for (const curCredit of activeCredits) {
            if (obCreditNeeded <= 0) break;
            const take = Math.min(obCreditNeeded, curCredit.balanceAmount);
            if (take <= 0) continue;

            await tx.creditAllocation.create({
              data: {
                creditId: curCredit.id,
                obligationId: ob.id,
                allocatedAmount: take,
              },
            });

            const newUtil = curCredit.utilizedAmount + take;
            const newBal = Math.max(0, curCredit.amount - newUtil);
            const newStatus = newBal <= 0 ? "FULLY_UTILIZED" : "ACTIVE";

            await tx.studentCredit.update({
              where: { id: curCredit.id },
              data: {
                utilizedAmount: newUtil,
                balanceAmount: newBal,
                status: newStatus,
              },
            });

            curCredit.balanceAmount = newBal;
            obCreditNeeded -= take;
            recordedCreditAllocations.push({
              creditId: curCredit.id,
              obligationId: ob.id,
              amount: take,
            });
          }
        }
      }

      // 2. If cash payment was made (payAmount > 0), create Payment record
      let paymentRecord: any = null;
      let receiptRecord: any = null;

      if (payAmount > 0) {
        // Construct summary string of covered fee months
        const coveredMonths = obligationUpdates
          .map((u) => u.feeMonth)
          .filter(Boolean)
          .join(", ");
        const finalFeeMonth = feeMonth ? String(feeMonth).trim() : coveredMonths || "Advance / Dues";

        paymentRecord = await tx.payment.create({
          data: {
            tenantId,
            studentId,
            sessionId: targetSessionId,
            receiptNumber: cleanReceiptNumber,
            feeMonth: finalFeeMonth,
            amount: payAmount,
            paymentMethod,
            transactionRef: transactionRef ? transactionRef.trim() : null,
            notes: notes ? notes.trim() : null,
            collectedByUserId: user.userId,
            paidAt: new Date(),
          },
        });

        // Create PaymentAllocation records
        for (const pa of recordedPaymentAllocations) {
          await tx.paymentAllocation.create({
            data: {
              paymentId: paymentRecord.id,
              obligationId: pa.obligationId,
              allocatedAmount: pa.amount,
            },
          });
        }

        // If excess cash exists, retain as Advance Credit
        let newCreditRecord: any = null;
        if (excessCashAdvance > 0) {
          newCreditRecord = await tx.studentCredit.create({
            data: {
              tenantId,
              studentId,
              paymentId: paymentRecord.id,
              amount: excessCashAdvance,
              utilizedAmount: 0,
              balanceAmount: excessCashAdvance,
              status: "ACTIVE",
              description: `Advance credit from payment receipt ${cleanReceiptNumber}`,
            },
          });
        }

        // Calculate remaining active dues and total available credit
        const allObsAfter = await tx.studentFeeObligation.findMany({
          where: { tenantId, studentId, sessionId: targetSessionId, isCancelled: false },
          select: { balanceAmount: true },
        });
        const remainingTotalDues = allObsAfter.reduce((sum, o) => sum + o.balanceAmount, 0);

        const allCreditsAfter = await tx.studentCredit.findMany({
          where: { tenantId, studentId, status: "ACTIVE" },
          select: { balanceAmount: true },
        });
        const remainingTotalCredit = allCreditsAfter.reduce((sum, c) => sum + c.balanceAmount, 0);

        // Create official Receipt record
        receiptRecord = await tx.receipt.create({
          data: {
            tenantId,
            paymentId: paymentRecord.id,
            receiptNumber: cleanReceiptNumber,
            issuedBy: user.name,
            metadataJson: JSON.stringify({
              receiptNumber: cleanReceiptNumber,
              feeMonth: finalFeeMonth,
              paymentAmount: payAmount,
              paymentMethod,
              transactionRef: transactionRef || "",
              studentName: student.name,
              admissionNumber: student.admissionNumber,
              className: student.enrollments[0]?.class.name || "N/A",
              sectionName: student.enrollments[0]?.section.name || "N/A",
              rollNumber: student.enrollments[0]?.rollNumber || "",
              allocations: obligationUpdates,
              creditUtilized: creditActuallyUtilized,
              advanceCreditCreated: excessCashAdvance,
              remainingDues: remainingTotalDues,
              availableCredit: remainingTotalCredit,
              notes: notes || "",
            }),
          },
        });

        // Audit Log
        await tx.auditLog.create({
          data: {
            tenantId,
            userId: user.userId,
            action: "PAYMENT",
            entityType: "PAYMENT",
            entityId: paymentRecord.id,
            detailsJson: JSON.stringify({
              receiptNumber: cleanReceiptNumber,
              amount: payAmount,
              allocationsCount: obligationUpdates.length,
              advanceCreditCreated: excessCashAdvance,
              creditUtilized: creditActuallyUtilized,
              studentName: student.name,
            }),
          },
        });
      } else if (creditActuallyUtilized > 0) {
        // Pure credit application with zero fresh cash
        await tx.auditLog.create({
          data: {
            tenantId,
            userId: user.userId,
            action: "APPLY_CREDIT",
            entityType: "STUDENT_CREDIT",
            entityId: studentId,
            detailsJson: JSON.stringify({
              creditUtilized: creditActuallyUtilized,
              allocationsCount: obligationUpdates.length,
              studentName: student.name,
            }),
          },
        });
      }

      // Re-fetch final balances
      const finalDues = (
        await tx.studentFeeObligation.findMany({
          where: { tenantId, studentId, sessionId: targetSessionId },
          select: { balanceAmount: true },
        })
      ).reduce((sum, o) => sum + o.balanceAmount, 0);

      const finalCredit = (
        await tx.studentCredit.findMany({
          where: { tenantId, studentId, status: "ACTIVE" },
          select: { balanceAmount: true },
        })
      ).reduce((sum, c) => sum + c.balanceAmount, 0);

      return {
        payment: paymentRecord,
        receipt: receiptRecord,
        receiptNumber: receiptRecord?.receiptNumber || null,
        allocations: obligationUpdates,
        advanceCreditCreated: excessCashAdvance,
        creditUtilized: creditActuallyUtilized,
        remainingDues: finalDues,
        availableCredit: finalCredit,
      };
    });

    return NextResponse.json({
      success: true,
      message: result.receiptNumber
        ? `Payment of ₹${payAmount} processed. Receipt: ${result.receiptNumber}`
        : `Credit of ₹${creditActuallyUtilized} applied successfully.`,
      ...result,
    });
  } catch (err: unknown) {
    console.error("Payment collection error:", err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to record payment" },
      { status: 500 }
    );
  }
}
