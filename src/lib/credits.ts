import { prisma } from "./prisma";
import { ACADEMIC_MONTHS } from "./utils";

export interface StudentCreditSummary {
  totalCredit: number;
  totalUtilized: number;
  availableCredit: number;
  credits: any[];
}

/**
 * Returns available active advance credit balance and history for a student
 */
export async function getStudentCreditSummary(
  tenantId: string,
  studentId: string,
  tx?: any
): Promise<StudentCreditSummary> {
  const db = tx || prisma;

  const credits = await db.studentCredit.findMany({
    where: {
      tenantId,
      studentId,
      status: "ACTIVE",
    },
    orderBy: { createdAt: "asc" },
    include: {
      allocations: {
        include: {
          obligation: true,
        },
      },
    },
  });

  const totalCredit = credits.reduce((sum: number, c: any) => sum + (c.amount || 0), 0);
  const totalUtilized = credits.reduce((sum: number, c: any) => sum + (c.utilizedAmount || 0), 0);
  const availableCredit = credits.reduce((sum: number, c: any) => sum + (c.balanceAmount || 0), 0);

  return {
    totalCredit,
    totalUtilized,
    availableCredit: Math.max(0, availableCredit),
    credits,
  };
}

/**
 * Automatically applies available advance credits to unpaid or partially paid
 * fee obligations for a student in chronological order (April -> March).
 */
export async function autoApplyStudentCredits({
  tenantId,
  studentId,
  sessionId,
  maxAmountToApply,
  tx,
}: {
  tenantId: string;
  studentId: string;
  sessionId?: string;
  maxAmountToApply?: number;
  tx?: any;
}) {
  const db = tx || prisma;

  let remainingCap =
    typeof maxAmountToApply === "number" && maxAmountToApply >= 0
      ? maxAmountToApply
      : Infinity;

  if (remainingCap <= 0) return { appliedTotal: 0, appliedAllocations: [] };

  // 1. Fetch active credits with positive balance
  const activeCredits = await db.studentCredit.findMany({
    where: {
      tenantId,
      studentId,
      status: "ACTIVE",
      balanceAmount: { gt: 0 },
    },
    orderBy: { createdAt: "asc" },
  });

  if (activeCredits.length === 0) return { appliedTotal: 0, appliedAllocations: [] };

  // 2. Fetch unpaid or partially paid obligations in chronological order
  const obligations = await db.studentFeeObligation.findMany({
    where: {
      tenantId,
      studentId,
      ...(sessionId ? { sessionId } : {}),
      status: { in: ["UNPAID", "PARTIAL"] },
      isCancelled: false,
      balanceAmount: { gt: 0 },
    },
  });

  if (obligations.length === 0) return { appliedTotal: 0, appliedAllocations: [] };

  // Sort chronologically by academic calendar (April -> March), then by dueDate / createdAt
  obligations.sort((a: any, b: any) => {
    const idxA = a.feeMonth ? ACADEMIC_MONTHS.indexOf(a.feeMonth as any) : -1;
    const idxB = b.feeMonth ? ACADEMIC_MONTHS.indexOf(b.feeMonth as any) : -1;
    if (idxA !== -1 && idxB !== -1) {
      return idxA - idxB;
    }
    const timeA = a.dueDate ? new Date(a.dueDate).getTime() : new Date(a.createdAt).getTime();
    const timeB = b.dueDate ? new Date(b.dueDate).getTime() : new Date(b.createdAt).getTime();
    return timeA - timeB;
  });

  let creditIdx = 0;
  let appliedTotal = 0;
  const appliedAllocations: any[] = [];

  for (const ob of obligations) {
    if (ob.balanceAmount <= 0 || remainingCap <= 0) continue;

    while (ob.balanceAmount > 0 && creditIdx < activeCredits.length && remainingCap > 0) {
      const curCredit = activeCredits[creditIdx];
      if (curCredit.balanceAmount <= 0) {
        creditIdx++;
        continue;
      }

      const allocAmount = Math.min(ob.balanceAmount, curCredit.balanceAmount, remainingCap);
      if (allocAmount <= 0) break;

      // 1. Create CreditAllocation
      const credAlloc = await db.creditAllocation.create({
        data: {
          creditId: curCredit.id,
          obligationId: ob.id,
          allocatedAmount: allocAmount,
        },
      });

      // 2. Update StudentCredit
      const newUtilized = curCredit.utilizedAmount + allocAmount;
      const newCreditBal = Math.max(0, curCredit.amount - newUtilized);
      const newCreditStatus = newCreditBal <= 0 ? "EXHAUSTED" : "ACTIVE";

      await db.studentCredit.update({
        where: { id: curCredit.id },
        data: {
          utilizedAmount: newUtilized,
          balanceAmount: newCreditBal,
          status: newCreditStatus,
        },
      });

      curCredit.utilizedAmount = newUtilized;
      curCredit.balanceAmount = newCreditBal;
      curCredit.status = newCreditStatus;

      // 3. Update obligation
      const newPaid = ob.paidAmount + allocAmount;
      const newObBal = Math.max(0, ob.netPayable - newPaid);
      const newObStatus = newObBal <= 0 ? "PAID" : newPaid > 0 ? "PARTIAL" : "UNPAID";

      await db.studentFeeObligation.update({
        where: { id: ob.id },
        data: {
          paidAmount: newPaid,
          balanceAmount: newObBal,
          status: newObStatus,
        },
      });

      ob.paidAmount = newPaid;
      ob.balanceAmount = newObBal;
      ob.status = newObStatus;

      appliedTotal += allocAmount;
      remainingCap -= allocAmount;
      appliedAllocations.push({
        allocationId: credAlloc.id,
        creditId: curCredit.id,
        obligationId: ob.id,
        feeMonth: ob.feeMonth,
        amount: allocAmount,
      });

      if (curCredit.balanceAmount <= 0) {
        creditIdx++;
      }
    }

    if (creditIdx >= activeCredits.length || remainingCap <= 0) {
      break;
    }
  }

  return { appliedTotal, appliedAllocations };
}

/**
 * Manually applies an exact amount from available credits to selected obligations.
 */
export async function applyStudentCreditToObligations({
  tenantId,
  studentId,
  amountToApply,
  allocations,
  tx,
}: {
  tenantId: string;
  studentId: string;
  amountToApply: number;
  allocations?: { obligationId: string; amount: number }[];
  tx?: any;
}) {
  const db = tx || prisma;

  if (amountToApply <= 0) return { appliedTotal: 0, appliedAllocations: [] };

  const summary = await getStudentCreditSummary(tenantId, studentId, db);
  if (summary.availableCredit < amountToApply) {
    throw new Error(
      `Requested credit usage (₹${amountToApply}) exceeds available credit (₹${summary.availableCredit}).`
    );
  }

  const activeCredits = summary.credits.filter((c: any) => c.balanceAmount > 0);
  let creditIdx = 0;
  let remainingToApply = amountToApply;
  const appliedAllocations: any[] = [];

  if (allocations && allocations.length > 0) {
    for (const alloc of allocations) {
      if (remainingToApply <= 0) break;
      const targetAmount = Math.min(alloc.amount, remainingToApply);
      if (targetAmount <= 0) continue;

      const ob = await db.studentFeeObligation.findUnique({
        where: { id: alloc.obligationId },
      });
      if (!ob || ob.tenantId !== tenantId || ob.studentId !== studentId) {
        throw new Error(`Obligation not found for student.`);
      }

      let obNeeded = Math.min(targetAmount, ob.balanceAmount);

      while (obNeeded > 0 && creditIdx < activeCredits.length) {
        const curCredit = activeCredits[creditIdx];
        if (curCredit.balanceAmount <= 0) {
          creditIdx++;
          continue;
        }

        const chunk = Math.min(obNeeded, curCredit.balanceAmount);
        if (chunk <= 0) break;

        await db.creditAllocation.create({
          data: {
            creditId: curCredit.id,
            obligationId: ob.id,
            allocatedAmount: chunk,
          },
        });

        const newUtil = curCredit.utilizedAmount + chunk;
        const newBal = Math.max(0, curCredit.amount - newUtil);
        const newStatus = newBal <= 0 ? "FULLY_UTILIZED" : "ACTIVE";

        await db.studentCredit.update({
          where: { id: curCredit.id },
          data: {
            utilizedAmount: newUtil,
            balanceAmount: newBal,
            status: newStatus,
          },
        });

        curCredit.utilizedAmount = newUtil;
        curCredit.balanceAmount = newBal;
        curCredit.status = newStatus;

        const newPaid = ob.paidAmount + chunk;
        const newObBal = Math.max(0, ob.netPayable - newPaid);
        const newObStatus = newObBal <= 0 ? "PAID" : newPaid > 0 ? "PARTIAL" : "UNPAID";

        await db.studentFeeObligation.update({
          where: { id: ob.id },
          data: {
            paidAmount: newPaid,
            balanceAmount: newObBal,
            status: newObStatus,
          },
        });

        ob.paidAmount = newPaid;
        ob.balanceAmount = newObBal;
        ob.status = newObStatus;

        obNeeded -= chunk;
        remainingToApply -= chunk;
        appliedAllocations.push({
          creditId: curCredit.id,
          obligationId: ob.id,
          feeMonth: ob.feeMonth,
          amount: chunk,
        });

        if (curCredit.balanceAmount <= 0) {
          creditIdx++;
        }
      }
    }
  } else {
    // Auto-waterfall across unpaid obligations
    return autoApplyStudentCredits({
      tenantId,
      studentId,
      maxAmountToApply: amountToApply,
      tx: db,
    });
  }

  return { appliedTotal: amountToApply - remainingToApply, appliedAllocations };
}
