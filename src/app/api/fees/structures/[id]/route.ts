import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateStudentMonthlyFeeObligations } from "@/lib/monthlyFees";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const structureId = params.id;

  const structure = await prisma.feeStructure.findFirst({
    where: { id: structureId, tenantId },
    include: {
      session: true,
      class: true,
      versions: {
        orderBy: { versionNumber: "desc" },
        include: {
          items: { include: { category: true } },
          createdByUser: { select: { id: true, name: true, role: true } },
          _count: { select: { obligations: true } },
        },
      },
      items: {
        include: { category: true },
      },
      _count: {
        select: { obligations: true },
      },
    },
  });

  if (!structure) {
    return NextResponse.json(
      { success: false, error: "Fee structure not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, structure });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  // Both Accountant and Principal can manage fee structures
  const { user, errorResponse } = await requireAuth(req, "fee:structure");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const structureId = params.id;

  try {
    const body = await req.json();
    const { name, items, dueDay, effectiveFrom, changeReason } = body;

    const existing = await prisma.feeStructure.findFirst({
      where: { id: structureId, tenantId },
      include: {
        session: true,
        versions: {
          orderBy: { versionNumber: "desc" },
          include: { items: true },
        },
        _count: {
          select: { obligations: true },
        },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Fee structure not found" },
        { status: 404 }
      );
    }

    const hasObligations = (existing._count?.obligations || 0) > 0;
    const itemsProvided = items && Array.isArray(items) && items.length > 0;

    let totalAmount = existing.totalAmount;
    if (itemsProvided) {
      totalAmount = items.reduce(
        (sum: number, it: { amount: number }) => sum + (Number(it.amount) || 0),
        0
      );
    }

    // CASE 1: Active structure that has already generated obligations
    if (hasObligations && itemsProvided) {
      if (!effectiveFrom || !changeReason || !changeReason.trim()) {
        return NextResponse.json(
          {
            success: false,
            error:
              "This fee structure has already generated student fee demands. To protect historical integrity, modifying it creates a new version requiring an effective start date (effectiveFrom) and a reason (changeReason).",
          },
          { status: 400 }
        );
      }

      const parsedEffectiveFrom = new Date(effectiveFrom);
      if (isNaN(parsedEffectiveFrom.getTime())) {
        return NextResponse.json(
          { success: false, error: "Invalid effective start date provided" },
          { status: 400 }
        );
      }

      const latestVersion = existing.versions[0];
      if (latestVersion) {
        const latestFrom = new Date(latestVersion.effectiveFrom);
        if (parsedEffectiveFrom <= latestFrom) {
          return NextResponse.json(
            {
              success: false,
              error: `New version effective date (${parsedEffectiveFrom.toISOString().slice(0, 10)}) must be strictly later than Version ${latestVersion.versionNumber}'s effective date (${latestFrom.toISOString().slice(0, 10)}). Overlapping active versions are rejected.`,
            },
            { status: 400 }
          );
        }
      }

      const nextVersionNumber = (latestVersion?.versionNumber || 1) + 1;

      await prisma.$transaction(async (tx) => {
        // 1. Supersede previous active version
        if (latestVersion) {
          await tx.feeStructureVersion.update({
            where: { id: latestVersion.id },
            data: {
              effectiveTo: new Date(parsedEffectiveFrom.getTime() - 1000),
              status: "SUPERSEDED",
            },
          });
        }

        // 2. Create new FeeStructureVersion
        const newVersion = await tx.feeStructureVersion.create({
          data: {
            tenantId,
            structureId,
            versionNumber: nextVersionNumber,
            status: "ACTIVE",
            effectiveFrom: parsedEffectiveFrom,
            effectiveTo: null,
            totalAmount,
            changeReason: changeReason.trim(),
            createdByUserId: user.userId,
          },
        });

        // 3. Create items linked to the new version
        for (const it of items) {
          await tx.feeStructureItem.create({
            data: {
              structureId,
              versionId: newVersion.id,
              categoryId: it.categoryId,
              amount: Number(it.amount) || 0,
              frequency: it.frequency || "ANNUAL",
            },
          });
        }

        // 4. Update structure header
        await tx.feeStructure.update({
          where: { id: structureId },
          data: {
            ...(name && { name: name.trim() }),
            totalAmount,
            ...(dueDay !== undefined && { dueDay: Number(dueDay) || 10 }),
          },
        });

        // 5. Re-evaluate future unpaid obligations for enrolled students
        const enrolledStudents = await tx.studentEnrollment.findMany({
          where: { tenantId, sessionId: existing.sessionId, classId: existing.classId, status: "ACTIVE" },
          select: { studentId: true },
        });

        for (const es of enrolledStudents) {
          await generateStudentMonthlyFeeObligations({
            tenantId,
            studentId: es.studentId,
            sessionId: existing.sessionId,
            classId: existing.classId,
            tx,
          });
        }
      });

      // Audit Log
      await prisma.auditLog.create({
        data: {
          tenantId,
          userId: user.userId,
          action: "FEE_STRUCTURE_VERSION_CREATE",
          entityType: "FeeStructureVersion",
          entityId: structureId,
          detailsJson: JSON.stringify({
            updatedBy: user.name,
            role: user.role,
            versionNumber: nextVersionNumber,
            effectiveFrom: parsedEffectiveFrom.toISOString(),
            changeReason: changeReason.trim(),
            totalAmount,
          }),
        },
      });
    } else {
      // CASE 2: Unused draft structure or header-only update
      await prisma.$transaction(async (tx) => {
        // Update header
        await tx.feeStructure.update({
          where: { id: structureId },
          data: {
            ...(name && { name: name.trim() }),
            totalAmount,
            ...(dueDay !== undefined && { dueDay: Number(dueDay) || 10 }),
          },
        });

        if (itemsProvided) {
          // If a version 1 exists, update its items
          let v1Id = existing.versions[0]?.id;
          if (!v1Id) {
            const createdV1 = await tx.feeStructureVersion.create({
              data: {
                tenantId,
                structureId,
                versionNumber: 1,
                status: "ACTIVE",
                effectiveFrom: existing.session?.startDate || new Date(),
                effectiveTo: null,
                totalAmount,
                changeReason: "Initial fee structure",
                createdByUserId: user.userId,
              },
            });
            v1Id = createdV1.id;
          } else {
            await tx.feeStructureVersion.update({
              where: { id: v1Id },
              data: { totalAmount },
            });
            await tx.feeStructureItem.deleteMany({
              where: { structureId },
            });
          }

          for (const it of items) {
            await tx.feeStructureItem.create({
              data: {
                structureId,
                versionId: v1Id,
                categoryId: it.categoryId,
                amount: Number(it.amount) || 0,
                frequency: it.frequency || "ANNUAL",
              },
            });
          }
        }
      });

      await prisma.auditLog.create({
        data: {
          tenantId,
          userId: user.userId,
          action: "UPDATE_FEE_STRUCTURE",
          entityType: "FEE_STRUCTURE",
          entityId: structureId,
          detailsJson: JSON.stringify({
            updatedBy: user.name,
            role: user.role,
            totalAmount,
          }),
        },
      });
    }

    const populated = await prisma.feeStructure.findUnique({
      where: { id: structureId },
      include: {
        session: true,
        class: true,
        versions: {
          orderBy: { versionNumber: "desc" },
          include: {
            items: { include: { category: true } },
            createdByUser: { select: { id: true, name: true, role: true } },
            _count: { select: { obligations: true } },
          },
        },
        items: { include: { category: true } },
        _count: { select: { obligations: true } },
      },
    });

    return NextResponse.json({ success: true, structure: populated });
  } catch (err: unknown) {
    console.error("Update fee structure error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update fee structure" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "fee:structure");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const structureId = params.id;

  try {
    const structure = await prisma.feeStructure.findFirst({
      where: { id: structureId, tenantId },
      include: {
        obligations: {
          include: {
            allocations: true,
          },
        },
      },
    });

    if (!structure) {
      return NextResponse.json(
        { success: false, error: "Fee structure not found" },
        { status: 404 }
      );
    }

    // Check if any payment allocations or collected amounts exist for this structure's obligations
    const hasRecordedPayments = structure.obligations.some(
      (ob) => ob.allocations.length > 0 || ob.paidAmount > 0
    );

    if (hasRecordedPayments) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Cannot delete fee structure: Payments have already been recorded against it. Please void/delete those payment transactions first or edit the structure.",
        },
        { status: 400 }
      );
    }

    // Atomically delete unpaid obligations, fee structure items, and structure
    await prisma.$transaction(async (tx) => {
      await tx.studentFeeObligation.deleteMany({
        where: { structureId, tenantId },
      });
      await tx.feeStructureItem.deleteMany({
        where: { structureId },
      });
      await tx.feeStructure.delete({
        where: { id: structureId },
      });
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: "DELETE_FEE_STRUCTURE",
        entityType: "FEE_STRUCTURE",
        entityId: structureId,
        detailsJson: JSON.stringify({
          deletedBy: user.name,
          structureName: structure.name,
          classId: structure.classId,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Fee structure deleted successfully",
    });
  } catch (err: unknown) {
    console.error("Delete fee structure error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to delete fee structure" },
      { status: 500 }
    );
  }
}
