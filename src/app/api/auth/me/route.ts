import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json(
      { success: false, error: "Not authenticated" },
      { status: 401 }
    );
  }

  // Fetch fresh tenant & active session
  let activeSession = null;
  let tenant = null;

  if (user.tenantId) {
    tenant = await prisma.tenant.findUnique({
      where: { id: user.tenantId },
    });

    activeSession = await prisma.academicSession.findFirst({
      where: { tenantId: user.tenantId, isCurrent: true },
    });
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      isDeleted: true,
      avatarUrl: true,
    },
  });

  // If user was deleted or deactivated in database, invalidate the session cookie
  if (!dbUser || dbUser.isDeleted || dbUser.status !== "ACTIVE") {
    const res = NextResponse.json(
      { success: false, error: "Session invalid or user inactive" },
      { status: 401 }
    );
    res.cookies.set("classorbit_session", "", {
      httpOnly: true,
      expires: new Date(0),
      path: "/",
    });
    return res;
  }

  return NextResponse.json({
    success: true,
    user: {
      ...user,
      avatarUrl: dbUser?.avatarUrl || null,
      tenantName: tenant?.name || user.tenantName,
      tenantCode: tenant?.code || user.tenantCode,
      currencySymbol: tenant?.currencySymbol || user.currencySymbol,
      logoUrl: tenant?.logoUrl,
      coverUrl: tenant?.coverUrl,
      activationStatus: tenant?.activationStatus || "ACTIVE",
    },
    activeSession: activeSession
      ? {
          id: activeSession.id,
          name: activeSession.name,
          startDate: activeSession.startDate,
          endDate: activeSession.endDate,
        }
      : null,
  });
}
