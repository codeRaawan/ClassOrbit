import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  const sessions = await prisma.academicSession.findMany({
    where: { tenantId },
    orderBy: { startDate: "desc" },
    include: {
      _count: {
        select: {
          enrollments: true,
          structures: true,
        },
      },
    },
  });

  return NextResponse.json({ success: true, sessions });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "session:manage");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const { name, startDate, endDate, isCurrent } = body;

    if (!name || !startDate || !endDate) {
      return NextResponse.json(
        { success: false, error: "Session name, start date and end date are required" },
        { status: 400 }
      );
    }

    const cleanName = name.trim();

    // Check duplicate
    const existing = await prisma.academicSession.findFirst({
      where: { tenantId, name: cleanName },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, error: `Academic session '${cleanName}' already exists` },
        { status: 409 }
      );
    }

    const newSession = await prisma.$transaction(async (tx) => {
      if (isCurrent) {
        // Demote previous current sessions
        await tx.academicSession.updateMany({
          where: { tenantId, isCurrent: true },
          data: { isCurrent: false },
        });
      }

      return tx.academicSession.create({
        data: {
          tenantId,
          name: cleanName,
          startDate: new Date(startDate),
          endDate: new Date(endDate),
          isCurrent: !!isCurrent,
          status: "ACTIVE",
        },
      });
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: "CREATE",
        entityType: "SESSION",
        entityId: newSession.id,
        detailsJson: JSON.stringify({ name: cleanName }),
      },
    });

    return NextResponse.json({ success: true, session: newSession });
  } catch (err: unknown) {
    console.error("Create session error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to create academic session" },
      { status: 500 }
    );
  }
}
