import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "user:manage");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const targetUserId = params.id;

  try {
    const body = await req.json();
    const { name, phone, role, status, avatarUrl, restore } = body;

    const existing = await prisma.user.findFirst({
      where: { id: targetUserId, tenantId },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Staff user record not found" },
        { status: 404 }
      );
    }

    const updated = await prisma.user.update({
      where: { id: targetUserId },
      data: {
        ...(name && { name: name.trim() }),
        phone: phone !== undefined ? (phone ? phone.trim() : null) : undefined,
        ...(role && { role }),
        ...(status && { status }),
        avatarUrl: avatarUrl !== undefined ? avatarUrl : undefined,
        ...(restore && { isDeleted: false, status: "ACTIVE", deletedAt: null }),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        status: true,
        avatarUrl: true,
        isDeleted: true,
        createdAt: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: restore ? "RESTORE_STAFF" : "UPDATE_STAFF",
        entityType: "USER",
        entityId: targetUserId,
        detailsJson: JSON.stringify(body),
      },
    });

    return NextResponse.json({ success: true, user: updated });
  } catch (err: unknown) {
    console.error("Update staff error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update staff record" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req, "user:manage");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const targetUserId = params.id;

  if (targetUserId === user.userId) {
    return NextResponse.json(
      { success: false, error: "You cannot delete your own active administrator account" },
      { status: 400 }
    );
  }

  const existing = await prisma.user.findFirst({
    where: { id: targetUserId, tenantId },
  });

  if (!existing) {
    return NextResponse.json(
      { success: false, error: "Staff user record not found" },
      { status: 404 }
    );
  }

  // Safe soft delete: Preserve all past work, receipts, transactions, and audit trail!
  const archived = await prisma.user.update({
    where: { id: targetUserId },
    data: {
      status: "INACTIVE",
      isDeleted: true,
      deletedAt: new Date(),
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      isDeleted: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      tenantId,
      userId: user.userId,
      action: "ARCHIVE_STAFF",
      entityType: "USER",
      entityId: targetUserId,
      detailsJson: JSON.stringify({
        reason: "Staff departed / deleted. Historical work preserved.",
        staffName: existing.name,
        role: existing.role,
      }),
    },
  });

  return NextResponse.json({
    success: true,
    message: `${existing.name} (${existing.role}) has been marked as departed. Historical transactions and collections are preserved intact.`,
    user: archived,
  });
}
