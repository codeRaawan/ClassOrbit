import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateStudentMonthlyFeeObligations } from "@/lib/monthlyFees";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const sessionId = req.nextUrl.searchParams.get("sessionId");
  const classId = req.nextUrl.searchParams.get("classId");

  const structures = await prisma.feeStructure.findMany({
    where: {
      tenantId,
      ...(sessionId && { sessionId }),
      ...(classId && { classId }),
    },
    orderBy: { createdAt: "desc" },
    include: {
      session: true,
      class: true,
      versions: {
        orderBy: { versionNumber: "desc" },
        include: {
          items: { include: { category: true } },
          createdByUser: { select: { id: true, name: true, role: true } },
        },
      },
      items: {
        include: {
          category: true,
        },
      },
      _count: {
        select: { obligations: true },
      },
    },
  });

  return NextResponse.json({ success: true, structures });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "fee:structure");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const { name, sessionId, classId, items, dueDay = 10 } = body;

    if (!name || !sessionId || !classId || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, error: "Structure name, session, class, and at least one item are required" },
        { status: 400 }
      );
    }

    // Calculate total amount
    const totalAmount = items.reduce((acc: number, it: { amount: number }) => acc + (Number(it.amount) || 0), 0);

    const session = await prisma.academicSession.findFirst({
      where: { id: sessionId, tenantId },
    });

    const structure = await prisma.$transaction(async (tx) => {
      const struct = await tx.feeStructure.create({
        data: {
          tenantId,
          name: name.trim(),
          sessionId,
          classId,
          totalAmount,
          dueDay: Number(dueDay) || 10,
        },
      });

      // Initialize Version 1
      const v1 = await tx.feeStructureVersion.create({
        data: {
          tenantId,
          structureId: struct.id,
          versionNumber: 1,
          status: "ACTIVE",
          effectiveFrom: session?.startDate || new Date(),
          effectiveTo: null,
          totalAmount,
          changeReason: "Initial fee structure",
          createdByUserId: user.userId,
        },
      });

      for (const it of items) {
        await tx.feeStructureItem.create({
          data: {
            structureId: struct.id,
            versionId: v1.id,
            categoryId: it.categoryId,
            amount: Number(it.amount) || 0,
            frequency: it.frequency || "ANNUAL",
          },
        });
      }

      // Auto-assign fee obligations calculated from admission date till present
      const enrolledStudents = await tx.studentEnrollment.findMany({
        where: { tenantId, sessionId, classId, status: "ACTIVE" },
        select: { studentId: true },
      });

      for (const es of enrolledStudents) {
        await generateStudentMonthlyFeeObligations({
          tenantId,
          studentId: es.studentId,
          sessionId,
          classId,
          tx,
        });
      }

      return struct;
    });

    const populated = await prisma.feeStructure.findUnique({
      where: { id: structure.id },
      include: {
        session: true,
        class: true,
        versions: {
          orderBy: { versionNumber: "desc" },
          include: {
            items: { include: { category: true } },
            createdByUser: { select: { id: true, name: true, role: true } },
          },
        },
        items: { include: { category: true } },
      },
    });

    return NextResponse.json({ success: true, structure: populated });
  } catch (err: unknown) {
    console.error("Create fee structure error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to create fee structure" },
      { status: 500 }
    );
  }
}
