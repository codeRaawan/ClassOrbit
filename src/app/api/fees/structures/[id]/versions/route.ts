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
  const structureId = params.id;

  const structure = await prisma.feeStructure.findFirst({
    where: { id: structureId, tenantId },
    include: {
      class: true,
      session: true,
      versions: {
        orderBy: { versionNumber: "desc" },
        include: {
          items: {
            include: { category: true },
          },
          createdByUser: {
            select: { id: true, name: true, role: true, email: true },
          },
          _count: {
            select: { obligations: true },
          },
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

  // Build version comparisons (each version compared against the version preceding it)
  const versionsWithComparison = structure.versions.map((ver, idx) => {
    const prevVersion = structure.versions[idx + 1] || null;
    const diffItems: any[] = [];

    const prevItemMap = new Map<string, number>();
    if (prevVersion) {
      for (const it of prevVersion.items) {
        prevItemMap.set(it.categoryId, it.amount);
      }
    }

    for (const it of ver.items) {
      const prevAmt = prevItemMap.get(it.categoryId);
      if (prevAmt !== undefined) {
        diffItems.push({
          categoryId: it.categoryId,
          categoryName: it.category.name,
          frequency: it.frequency,
          currentAmount: it.amount,
          previousAmount: prevAmt,
          difference: it.amount - prevAmt,
        });
        prevItemMap.delete(it.categoryId);
      } else {
        diffItems.push({
          categoryId: it.categoryId,
          categoryName: it.category.name,
          frequency: it.frequency,
          currentAmount: it.amount,
          previousAmount: 0,
          difference: it.amount,
          isNew: true,
        });
      }
    }

    // Any removed items
    for (const [catId, prevAmt] of prevItemMap.entries()) {
      const removedItem = prevVersion?.items.find((i) => i.categoryId === catId);
      diffItems.push({
        categoryId: catId,
        categoryName: removedItem?.category.name || "Removed Category",
        frequency: removedItem?.frequency || "MONTHLY",
        currentAmount: 0,
        previousAmount: prevAmt,
        difference: -prevAmt,
        isRemoved: true,
      });
    }

    return {
      ...ver,
      previousVersionNumber: prevVersion?.versionNumber || null,
      comparisons: diffItems,
      totalDifference: prevVersion ? ver.totalAmount - prevVersion.totalAmount : 0,
    };
  });

  return NextResponse.json({
    success: true,
    structure: {
      id: structure.id,
      name: structure.name,
      className: structure.class.name,
      sessionName: structure.session.name,
      totalAmount: structure.totalAmount,
    },
    versions: versionsWithComparison,
  });
}
