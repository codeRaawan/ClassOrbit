import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { getMachineFingerprint, createActivationRequestToken } from "@/lib/licensing";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      institutionName,
      institutionCode,
      adminName,
      adminEmail,
      adminPassword,
      phone,
      address,
      currency = "INR",
      currencySymbol = "₹",
    } = body;

    if (!institutionName || !institutionCode || !adminEmail || !adminPassword) {
      return NextResponse.json(
        { success: false, error: "Required fields missing" },
        { status: 400 }
      );
    }

    const cleanCode = institutionCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
    const cleanEmail = adminEmail.trim().toLowerCase();

    // Check code / email uniqueness
    const existingTenant = await prisma.tenant.findUnique({
      where: { code: cleanCode },
    });
    if (existingTenant) {
      return NextResponse.json(
        { success: false, error: `Institution code '${cleanCode}' is already registered` },
        { status: 409 }
      );
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });
    if (existingUser) {
      return NextResponse.json(
        { success: false, error: `Account with email '${cleanEmail}' already exists` },
        { status: 409 }
      );
    }

    const hardwareId = getMachineFingerprint();
    const hashedPassword = await hashPassword(adminPassword);
    const slug = institutionName.toLowerCase().replace(/[^a-z0-9]+/g, "-");

    // Atomic tenant creation in PENDING_APPROVAL
    const result = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: institutionName.trim(),
          code: cleanCode,
          slug: `${slug}-${Math.floor(1000 + Math.random() * 9000)}`,
          phone: phone || null,
          email: cleanEmail,
          address: address || null,
          currency,
          currencySymbol,
          subscriptionStatus: "ACTIVE",
          activationStatus: "PENDING_APPROVAL",
          superAdminApproved: false,
          hardwareId,
        },
      });

      // Default Active Session (e.g. 2025-2026)
      const currentYear = new Date().getFullYear();
      const session = await tx.academicSession.create({
        data: {
          tenantId: tenant.id,
          name: `${currentYear}-${currentYear + 1}`,
          startDate: new Date(`${currentYear}-04-01`),
          endDate: new Date(`${currentYear + 1}-03-31`),
          isCurrent: true,
          status: "ACTIVE",
        },
      });

      // Default Classes
      const defaultClasses = ["Class 9", "Class 10", "Class 11", "Class 12"];
      for (let i = 0; i < defaultClasses.length; i++) {
        const cls = await tx.class.create({
          data: {
            tenantId: tenant.id,
            name: defaultClasses[i],
            code: `C${9 + i}`,
            displayOrder: i + 1,
          },
        });
        await tx.section.create({
          data: {
            tenantId: tenant.id,
            classId: cls.id,
            name: "Section A",
            capacity: 40,
          },
        });
      }

      // Default Fee Categories
      await tx.feeCategory.createMany({
        data: [
          { tenantId: tenant.id, name: "Tuition Fee", description: "Academic instruction" },
          { tenantId: tenant.id, name: "Annual Charges", description: "Campus amenities and library" },
          { tenantId: tenant.id, name: "Examination Fee", description: "Assessments and tests" },
        ],
      });

      // Principal User
      const principalUser = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email: cleanEmail,
          passwordHash: hashedPassword,
          name: adminName || "Principal",
          phone: phone || null,
          role: "PRINCIPAL",
          status: "ACTIVE",
        },
      });

      return { tenant, principalUser, session };
    });

    const activationRequestToken = createActivationRequestToken({
      schoolName: institutionName,
      schoolCode: cleanCode,
      principalName: adminName,
      principalEmail: cleanEmail,
    });

    return NextResponse.json({
      success: true,
      message: "Institution created successfully. Awaiting Super Admin activation approval.",
      tenant: result.tenant,
      user: {
        id: result.principalUser.id,
        email: result.principalUser.email,
        name: result.principalUser.name,
        role: result.principalUser.role,
      },
      activationRequestToken,
      hardwareId,
    });
  } catch (err: unknown) {
    console.error("Tenant registration error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to register institution" },
      { status: 500 }
    );
  }
}
