import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  const categories = await prisma.feeCategory.findMany({
    where: { tenantId },
    orderBy: { name: "asc" },
  });

  return NextResponse.json({ success: true, categories });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "fee:structure");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const { name, description } = body;

    if (!name || name.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: "Category name is required" },
        { status: 400 }
      );
    }

    const cleanName = name.trim();

    const existing = await prisma.feeCategory.findFirst({
      where: { tenantId, name: cleanName },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, error: `Fee category '${cleanName}' already exists` },
        { status: 409 }
      );
    }

    const category = await prisma.feeCategory.create({
      data: {
        tenantId,
        name: cleanName,
        description: description ? description.trim() : null,
      },
    });

    return NextResponse.json({ success: true, category });
  } catch (err: unknown) {
    console.error("Create fee category error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to create fee category" },
      { status: 500 }
    );
  }
}
