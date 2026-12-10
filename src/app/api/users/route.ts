import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "user:manage");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const includeArchived = req.nextUrl.searchParams.get("includeArchived") === "true";

  const users = await prisma.user.findMany({
    where: {
      tenantId,
      ...(includeArchived ? {} : { isDeleted: false }),
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      phone: true,
      status: true,
      avatarUrl: true,
      isDeleted: true,
      deletedAt: true,
      createdAt: true,
      _count: {
        select: {
          payments: true,
        },
      },
    },
  });

  return NextResponse.json({ success: true, users });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "user:manage");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const { name, email, password, role, phone, avatarUrl } = body;

    if (!name || !email || !password || !role) {
      return NextResponse.json(
        { success: false, error: "Name, email, password, and role are required" },
        { status: 400 }
      );
    }

    // If principal, only allow provisioning ACCOUNTANT or TEACHER
    if (user.role === "PRINCIPAL" && !["ACCOUNTANT", "TEACHER"].includes(role)) {
      return NextResponse.json(
        { success: false, error: "Principals can only provision Accountant and Teacher accounts" },
        { status: 403 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();

    const existing = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, error: `Account with email '${cleanEmail}' already exists` },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);

    const newUser = await prisma.user.create({
      data: {
        tenantId,
        name: name.trim(),
        email: cleanEmail,
        passwordHash,
        role,
        phone: phone ? phone.trim() : null,
        avatarUrl: avatarUrl ? avatarUrl.trim() : null,
        status: "ACTIVE",
        isDeleted: false,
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
        action: "CREATE",
        entityType: "USER",
        entityId: newUser.id,
        detailsJson: JSON.stringify({ email: cleanEmail, role }),
      },
    });

    return NextResponse.json({ success: true, user: newUser });
  } catch (err: unknown) {
    console.error("Create user error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to create user account" },
      { status: 500 }
    );
  }
}
