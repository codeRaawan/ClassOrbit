import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  { params }: { params: { receiptNumber: string } }
) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const receiptNumber = decodeURIComponent(params.receiptNumber);

  const receipt = await prisma.receipt.findFirst({
    where: { receiptNumber, tenantId },
    include: {
      tenant: true,
      payment: {
        include: {
          student: {
            include: {
              enrollments: {
                include: { class: true, section: true, session: true },
                orderBy: { createdAt: "desc" },
                take: 1,
              },
            },
          },
          collectedBy: {
            select: { name: true, role: true },
          },
          allocations: {
            include: {
              obligation: {
                include: {
                  structure: {
                    include: {
                      items: {
                        include: { category: true },
                      },
                    },
                  },
                },
              },
            },
          },
          advanceCredits: true,
        },
      },
    },
  });

  if (!receipt) {
    return NextResponse.json(
      { success: false, error: "Receipt not found" },
      { status: 404 }
    );
  }

  // If role is STUDENT, verify that this receipt belongs to them
  if (user.role === "STUDENT") {
    const studentUser = await prisma.student.findFirst({
      where: { tenantId, userId: user.userId },
    });
    if (!studentUser || receipt.payment.studentId !== studentUser.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized access to this receipt" },
        { status: 403 }
      );
    }
  }

  const p = receipt.payment;
  const s = p.student;
  const activeEn = s.enrollments[0];
  const primaryAlloc = p.allocations[0];
  const obligation = primaryAlloc?.obligation;

  let parsedMeta = null;
  if (receipt.metadataJson) {
    try {
      parsedMeta = JSON.parse(receipt.metadataJson);
    } catch (e) {
      // ignore
    }
  }

  let assessedItems: any[] = [];
  if (obligation?.itemsJson) {
    try {
      const parsed = JSON.parse(obligation.itemsJson);
      assessedItems = parsed.map((it: any) => ({
        category: it.categoryName,
        amount: it.assessedAmount,
        frequency: it.frequency,
        overrideType: it.overrideType,
      }));
    } catch (e) {
      // fallback
    }
  }
  if (assessedItems.length === 0 && obligation?.structure?.items) {
    assessedItems = obligation.structure.items.map((it) => ({
      category: it.category.name,
      amount: it.amount,
      frequency: it.frequency,
    }));
  }

  return NextResponse.json({
    success: true,
    receipt: {
      receiptNumber: receipt.receiptNumber,
      feeMonth: p.feeMonth || (p.allocations.length > 1 ? `${p.allocations.length} Billing Periods` : "Current Billing Cycle"),
      issuedAt: receipt.issuedAt.toISOString(),
      issuedBy: receipt.issuedBy || p.collectedBy.name,
      amount: p.amount,
      paymentMethod: p.paymentMethod,
      transactionRef: p.transactionRef,
      notes: p.notes,
      metadata: parsedMeta,
      allocations: p.allocations.map((a) => ({
        id: a.id,
        obligationId: a.obligationId,
        month:
          a.obligation.obligationType === "MANUAL_CHARGE"
            ? a.obligation.chargeTitle || a.obligation.feeMonth || "Manual Charge"
            : a.obligation.feeMonth || "Annual/General",
        chargeTitle: a.obligation.chargeTitle,
        obligationType: a.obligation.obligationType,
        structureName:
          a.obligation.structure?.name ||
          (a.obligation.obligationType === "MANUAL_CHARGE"
            ? a.obligation.chargeTitle || "Manual Fee Charge"
            : "Class Fee Schedule"),
        amount: a.allocatedAmount,
        balanceRemaining: a.obligation.balanceAmount,
      })),
      advanceCredits: p.advanceCredits.map((c) => ({
        id: c.id,
        amount: c.amount,
        balanceAmount: c.balanceAmount,
        status: c.status,
      })),
      institution: {
        name: receipt.tenant.name,
        code: receipt.tenant.code,
        address: receipt.tenant.address,
        phone: receipt.tenant.phone,
        email: receipt.tenant.email,
        logoUrl: receipt.tenant.logoUrl,
        currencySymbol: receipt.tenant.currencySymbol,
      },
      student: {
        id: s.id,
        name: s.name,
        admissionNumber: s.admissionNumber,
        fatherName: s.fatherName,
        mobile: s.mobile,
        commuteMethod: s.commuteMethod || "SELF",
        transportStop: s.transportStop || "",
        transportFee: s.transportFee || 0,
        className: activeEn?.class.name || "N/A",
        sectionName: activeEn?.section.name || "N/A",
        rollNumber: activeEn?.rollNumber || "—",
        sessionName: activeEn?.session.name || "—",
      },
      breakdown: {
        structureName:
          obligation?.structure?.name ||
          (obligation?.obligationType === "MANUAL_CHARGE"
            ? obligation.chargeTitle || "Manual Fee Charge"
            : "Academic Fee"),
        baseAmount: obligation?.baseAmount || p.amount,
        discountAmount: obligation?.discountAmount || 0,
        concessionReason: obligation?.concessionReason || null,
        netPayable: obligation?.netPayable || p.amount,
        totalPaidSoFar: obligation?.paidAmount || p.amount,
        remainingBalance: obligation?.balanceAmount || 0,
        items: assessedItems,
      },
    },
  });
}
