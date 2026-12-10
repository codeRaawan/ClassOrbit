import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "session:manage");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const sessionId = params.id;

  try {
    const body = await req.json();
    const { name, startDate, endDate, isCurrent, status } = body;

    const existing = await prisma.academicSession.findFirst({
      where: { id: sessionId, tenantId },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Academic session not found" },
        { status: 404 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (isCurrent && !existing.isCurrent) {
        await tx.academicSession.updateMany({
          where: { tenantId, isCurrent: true },
          data: { isCurrent: false },
        });
      }

      return tx.academicSession.update({
        where: { id: sessionId },
        data: {
          ...(name && { name: name.trim() }),
          ...(startDate && { startDate: new Date(startDate) }),
          ...(endDate && { endDate: new Date(endDate) }),
          ...(isCurrent !== undefined && { isCurrent: !!isCurrent }),
          ...(status && { status }),
        },
      });
    });

    return NextResponse.json({ success: true, session: updated });
  } catch (err: unknown) {
    console.error("Update session error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update academic session" },
      { status: 500 }
    );
  }
}
