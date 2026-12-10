import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { comparePassword, signToken } from "@/lib/auth";
import { AuthUser, UserRole } from "@/types";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: "Email and password are required" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: {
        tenant: true,
      },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, error: "Invalid email or password" },
        { status: 401 }
      );
    }

    const passwordMatches = await comparePassword(password, user.passwordHash);
    if (!passwordMatches) {
      return NextResponse.json(
        { success: false, error: "Invalid email or password" },
        { status: 401 }
      );
    }

    if (user.isDeleted || user.deletedAt || user.status !== "ACTIVE") {
      return NextResponse.json(
        { success: false, error: "User account is suspended, deleted, or inactive" },
        { status: 403 }
      );
    }

    if (user.tenant && user.tenant.activationStatus === "PENDING_APPROVAL") {
      return NextResponse.json(
        {
          success: false,
          error: "School registration is pending Super Admin authorization. Please activate with your signed license key.",
          code: "PENDING_APPROVAL",
        },
        { status: 403 }
      );
    }

    const authPayload: AuthUser = {
      userId: user.id,
      tenantId: user.tenantId,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      phone: user.phone,
      tenantName: user.tenant?.name,
      tenantCode: user.tenant?.code,
      currencySymbol: user.tenant?.currencySymbol || "₹",
    };

    const token = await signToken(authPayload);

    // Audit log
    if (user.tenantId) {
      await prisma.auditLog.create({
        data: {
          tenantId: user.tenantId,
          userId: user.id,
          action: "LOGIN",
          entityType: "USER",
          entityId: user.id,
          detailsJson: JSON.stringify({ email: user.email, role: user.role }),
        },
      });
    }

    const res = NextResponse.json({
      success: true,
      user: authPayload,
      token,
    });

    // Set cookie (only set secure: true when running over HTTPS, allowing HTTP localhost desktop app)
    const isHttps = req.nextUrl.protocol === "https:";
    res.cookies.set("classorbit_session", token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    return res;
  } catch (error: unknown) {
    console.error("Login error:", error);
    return NextResponse.json(
      { success: false, error: "Authentication failed" },
      { status: 500 }
    );
  }
}
