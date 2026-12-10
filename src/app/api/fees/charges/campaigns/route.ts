import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const searchParams = req.nextUrl.searchParams;

  const sessionId = searchParams.get("sessionId");
  const classId = searchParams.get("classId");

  const campaigns = await prisma.bulkFeeAdjustment.findMany({
    where: {
      tenantId,
      ...(sessionId && { sessionId }),
      ...(classId && { classId }),
    },
    orderBy: { createdAt: "desc" },
    include: {
      class: true,
      section: true,
      category: true,
      session: true,
      createdByUser: {
        select: { id: true, name: true, role: true },
      },
    },
  });

  return NextResponse.json({
    success: true,
    campaigns,
  });
}
