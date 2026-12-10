import { NextRequest, NextResponse } from "next/server";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { AuthUser, UserRole } from "@/types";
import { AppPermission, assertPermission } from "./rbac";

const JWT_SECRET_STRING = process.env.JWT_SECRET || "classorbit_super_secret_jwt_key_2026_enterprise_saas_auth_signature";
const JWT_SECRET = new TextEncoder().encode(JWT_SECRET_STRING);

export async function hashPassword(plainText: string): Promise<string> {
  return bcrypt.hash(plainText, 10);
}

export async function comparePassword(plainText: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plainText, hash);
}

export async function signToken(payload: AuthUser): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(JWT_SECRET);
}

export async function verifyToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return {
      userId: payload.userId as string,
      tenantId: (payload.tenantId as string) || null,
      email: payload.email as string,
      name: payload.name as string,
      role: payload.role as UserRole,
      phone: (payload.phone as string) || null,
      tenantName: (payload.tenantName as string) || undefined,
      tenantCode: (payload.tenantCode as string) || undefined,
      currencySymbol: (payload.currencySymbol as string) || "₹",
    };
  } catch {
    return null;
  }
}

export async function getAuthUser(req: NextRequest): Promise<AuthUser | null> {
  // 1. Check Authorization Bearer header
  const authHeader = req.headers.get("Authorization");
  let token: string | null = null;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.substring(7);
  }

  // 2. Check HttpOnly Cookie "classorbit_session"
  if (!token) {
    const cookieToken = req.cookies.get("classorbit_session")?.value;
    if (cookieToken) token = cookieToken;
  }

  if (!token) return null;
  return verifyToken(token);
}

export async function requireAuth(
  req: NextRequest,
  requiredPermission?: AppPermission
): Promise<{ user: AuthUser; errorResponse?: NextResponse }> {
  const user = await getAuthUser(req);
  if (!user) {
    return {
      user: null as unknown as AuthUser,
      errorResponse: NextResponse.json(
        { success: false, error: "Unauthorized: Valid session required" },
        { status: 401 }
      ),
    };
  }

  if (requiredPermission) {
    try {
      assertPermission(user.role, requiredPermission);
    } catch {
      return {
        user,
        errorResponse: NextResponse.json(
          {
            success: false,
            error: `Forbidden: Lacks required permission '${requiredPermission}'`,
          },
          { status: 403 }
        ),
      };
    }
  }

  return { user };
}

export function enforceTenantIsolation(user: AuthUser, requestedTenantId?: string | null): string {
  if (user.role === "SUPER_ADMIN" && requestedTenantId) {
    return requestedTenantId;
  }
  if (!user.tenantId) {
    throw new Error("User has no associated tenant context");
  }
  if (requestedTenantId && requestedTenantId !== user.tenantId) {
    throw new Error("Security Violation: Cross-tenant data access blocked");
  }
  return user.tenantId;
}
