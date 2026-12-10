import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  if (!user.tenantId) {
    return NextResponse.json(
      { success: false, error: "No tenant associated with user" },
      { status: 400 }
    );
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: user.tenantId },
    include: {
      subscriptions: {
        where: { status: "ACTIVE" },
        take: 1,
      },
    },
  });

  return NextResponse.json({ success: true, tenant });
}

export async function PUT(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "tenant:settings");
  if (errorResponse) return errorResponse;

  if (!user.tenantId) {
    return NextResponse.json(
      { success: false, error: "No tenant associated with user" },
      { status: 400 }
    );
  }

  try {
    const body = await req.json();
    const { name, logoUrl, coverUrl, address, phone, email, currency, currencySymbol } = body;

    const updated = await prisma.tenant.update({
      where: { id: user.tenantId },
      data: {
        ...(name && { name: name.trim() }),
        logoUrl: logoUrl !== undefined ? logoUrl : undefined,
        coverUrl: coverUrl !== undefined ? coverUrl : undefined,
        address: address !== undefined ? address : undefined,
        phone: phone !== undefined ? phone : undefined,
        email: email !== undefined ? email : undefined,
        currency: currency || undefined,
        currencySymbol: currencySymbol || undefined,
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId: user.tenantId,
        userId: user.userId,
        action: "UPDATE",
        entityType: "TENANT",
        entityId: user.tenantId,
        detailsJson: JSON.stringify(body),
      },
    });

    return NextResponse.json({ success: true, tenant: updated });
  } catch (err: unknown) {
    console.error("Update tenant failed:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update institution settings" },
      { status: 500 }
    );
  }
}
