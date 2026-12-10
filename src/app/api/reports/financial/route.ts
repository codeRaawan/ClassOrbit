import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "report:financial");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const sessionId = req.nextUrl.searchParams.get("sessionId");

  // Determine target session
  let targetSessionId = sessionId;
  if (!targetSessionId) {
    const cur = await prisma.academicSession.findFirst({
      where: { tenantId, isCurrent: true },
    });
    targetSessionId = cur?.id || null;
  }

  // 1. Obligations aggregate
  const obligations = await prisma.studentFeeObligation.findMany({
    where: {
      tenantId,
      isCancelled: false,
      ...(targetSessionId && { sessionId: targetSessionId }),
    },
    include: {
      student: {
        include: {
          enrollments: {
            where: targetSessionId ? { sessionId: targetSessionId } : undefined,
            include: { class: true, section: true },
            take: 1,
          },
        },
      },
    },
  });

  const totalExpected = obligations.reduce((acc, ob) => acc + ob.netPayable, 0);
  const totalCollected = obligations.reduce((acc, ob) => acc + ob.paidAmount, 0);
  const totalPending = obligations.reduce((acc, ob) => acc + ob.balanceAmount, 0);
  const totalConcessions = obligations.reduce((acc, ob) => acc + (ob.discountAmount || 0), 0);
  const collectionRate = totalExpected > 0 ? (totalCollected / totalExpected) * 100 : 0;

  // Breakdown by regular vs manual charges
  const regularObs = obligations.filter((o) => o.obligationType !== "MANUAL_CHARGE");
  const manualObs = obligations.filter((o) => o.obligationType === "MANUAL_CHARGE");

  const regularFeeExpected = regularObs.reduce((sum, o) => sum + o.netPayable, 0);
  const regularFeeCollected = regularObs.reduce((sum, o) => sum + o.paidAmount, 0);
  const regularFeePending = regularObs.reduce((sum, o) => sum + o.balanceAmount, 0);

  const manualChargesExpected = manualObs.reduce((sum, o) => sum + o.netPayable, 0);
  const manualChargesCollected = manualObs.reduce((sum, o) => sum + o.paidAmount, 0);
  const manualChargesPending = manualObs.reduce((sum, o) => sum + o.balanceAmount, 0);

  // 2. Payments aggregate (Method breakdown)
  const payments = await prisma.payment.findMany({
    where: {
      tenantId,
      ...(targetSessionId && { sessionId: targetSessionId }),
    },
    orderBy: { paidAt: "asc" },
  });

  const methodBreakdown: Record<string, number> = {
    CASH: 0,
    UPI: 0,
    BANK_TRANSFER: 0,
    CHEQUE: 0,
  };

  payments.forEach((p) => {
    methodBreakdown[p.paymentMethod] = (methodBreakdown[p.paymentMethod] || 0) + p.amount;
  });

  // 3. Monthly collection trends for chart
  const monthlyTrendsMap: Record<string, number> = {};
  payments.forEach((p) => {
    const date = new Date(p.paidAt);
    const monthKey = date.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
    monthlyTrendsMap[monthKey] = (monthlyTrendsMap[monthKey] || 0) + p.amount;
  });

  const monthlyTrends = Object.entries(monthlyTrendsMap).map(([month, amount]) => ({
    month,
    collected: amount,
  }));

  // 4. Defaulters List
  const defaulters = obligations
    .filter((ob) => ob.balanceAmount > 0)
    .sort((a, b) => b.balanceAmount - a.balanceAmount)
    .map((ob) => ({
      obligationId: ob.id,
      studentId: ob.studentId,
      admissionNumber: ob.student.admissionNumber,
      studentName: ob.student.name,
      fatherName: ob.student.fatherName,
      mobile: ob.student.mobile,
      className: ob.student.enrollments[0]?.class.name || "N/A",
      sectionName: ob.student.enrollments[0]?.section.name || "N/A",
      obligationType: ob.obligationType || "REGULAR",
      feeMonth: ob.feeMonth,
      chargeTitle: ob.chargeTitle || ob.feeMonth || "Fee Schedule",
      netPayable: ob.netPayable,
      paidAmount: ob.paidAmount,
      balanceAmount: ob.balanceAmount,
      status: ob.status,
    }));

  return NextResponse.json({
    success: true,
    summary: {
      totalExpected,
      totalCollected,
      totalPending,
      totalConcessions,
      collectionRate: Math.round(collectionRate * 10) / 10,
      totalStudentsWithObligations: obligations.length,
      paidInFullCount: obligations.filter((o) => o.status === "PAID").length,
      partialCount: obligations.filter((o) => o.status === "PARTIAL").length,
      unpaidCount: obligations.filter((o) => o.status === "UNPAID").length,
      breakdown: {
        regular: {
          expected: regularFeeExpected,
          collected: regularFeeCollected,
          pending: regularFeePending,
        },
        manualCharges: {
          expected: manualChargesExpected,
          collected: manualChargesCollected,
          pending: manualChargesPending,
          count: manualObs.length,
        },
      },
    },
    paymentMethods: Object.entries(methodBreakdown).map(([method, amount]) => ({
      method,
      amount,
    })),
    monthlyTrends,
    defaulters,
  });
}
