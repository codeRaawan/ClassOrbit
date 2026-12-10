import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const sessionId = req.nextUrl.searchParams.get("sessionId");

  const classes = await prisma.class.findMany({
    where: { tenantId },
    orderBy: { displayOrder: "asc" },
    include: {
      sections: {
        orderBy: { name: "asc" },
        include: {
          _count: {
            select: {
              enrollments: sessionId ? { where: { sessionId } } : true,
            },
          },
        },
      },
      _count: {
        select: {
          enrollments: sessionId ? { where: { sessionId } } : true,
        },
      },
    },
  });

  return NextResponse.json({ success: true, classes });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "class:manage");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const { name, code, defaultSectionNames = ["Section A"] } = body;

    if (!name || name.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: "Class name is required" },
        { status: 400 }
      );
    }

    const cleanName = name.trim();

    // Check duplicate class name in tenant
    const existing = await prisma.class.findFirst({
      where: { tenantId, name: cleanName },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, error: `Class '${cleanName}' already exists` },
        { status: 409 }
      );
    }

    const highestOrder = await prisma.class.findFirst({
      where: { tenantId },
      orderBy: { displayOrder: "desc" },
      select: { displayOrder: true },
    });

    const newOrder = (highestOrder?.displayOrder || 0) + 1;

    const newClass = await prisma.$transaction(async (tx) => {
      const cls = await tx.class.create({
        data: {
          tenantId,
          name: cleanName,
          code: code ? code.trim() : null,
          displayOrder: newOrder,
        },
      });

      // Create default sections
      for (const secName of defaultSectionNames) {
        if (secName && secName.trim()) {
          await tx.section.create({
            data: {
              tenantId,
              classId: cls.id,
              name: secName.trim(),
              capacity: 40,
            },
          });
        }
      }

      return cls;
    });

    const populated = await prisma.class.findUnique({
      where: { id: newClass.id },
      include: { sections: true },
    });

    return NextResponse.json({ success: true, class: populated });
  } catch (err: unknown) {
    console.error("Create class error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to create class" },
      { status: 500 }
    );
  }
}
