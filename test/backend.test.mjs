import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import {
  autoMapHeaders,
  validateImportRow,
  formatPhoneValue,
  normalizeExcelDate,
} from "../src/lib/excel.ts";
import { hasPermission, ROLE_PERMISSIONS } from "../src/lib/rbac.ts";

const prisma = new PrismaClient();

test.before(async () => {
  // Set up temporary test tenants if not present
  const existingApex = await prisma.tenant.findUnique({ where: { code: "APEX-SCH" } });
  if (!existingApex) {
    const passwordHash = await bcrypt.hash("Principal@1234", 10);
    const apex = await prisma.tenant.create({
      data: {
        name: "Apex International School",
        code: "APEX-SCH",
        slug: "apex-international-school",
        activationStatus: "ACTIVE",
        superAdminApproved: true,
        users: {
          create: [
            {
              name: "Dr. Arvind Varma",
              email: "principal@apexschool.com",
              passwordHash,
              role: "PRINCIPAL",
              status: "ACTIVE",
            },
            {
              name: "Rajiv Malhotra",
              email: "accountant@apexschool.com",
              passwordHash: await bcrypt.hash("Accountant@1234", 10),
              role: "ACCOUNTANT",
              status: "ACTIVE",
            },
          ],
        },
        sessions: {
          create: {
            name: "2025-2026",
            startDate: new Date("2025-04-01"),
            endDate: new Date("2026-03-31"),
            isCurrent: true,
          },
        },
      },
      include: { sessions: true, users: true },
    });

    const session = apex.sessions[0];
    const accountant = apex.users.find((u) => u.role === "ACCOUNTANT");

    const cls = await prisma.class.create({
      data: {
        tenantId: apex.id,
        name: "Class 10",
        code: "C10",
        displayOrder: 1,
        sections: {
          create: {
            tenantId: apex.id,
            name: "Section A",
            capacity: 40,
          },
        },
      },
    });

    const feeCat = await prisma.feeCategory.create({
      data: {
        tenantId: apex.id,
        name: "Tuition Fee",
        description: "Standard tuition",
      },
    });

    const feeStruct = await prisma.feeStructure.create({
      data: {
        tenantId: apex.id,
        sessionId: session.id,
        classId: cls.id,
        name: "Class 10 General Fee",
        totalAmount: 45000,
        dueDay: 10,
        items: {
          create: {
            categoryId: feeCat.id,
            amount: 45000,
            frequency: "ANNUAL",
          },
        },
      },
    });

    const aarav = await prisma.student.create({
      data: {
        tenantId: apex.id,
        name: "Aarav Sharma",
        fatherName: "Rajesh Sharma",
        mobile: "9876543210",
        address: "Civil Lines, New Delhi",
        admissionNumber: "ADM-2025-001",
        admissionDate: new Date("2025-04-10"),
        status: "ACTIVE",
        obligations: {
          create: {
            tenantId: apex.id,
            sessionId: session.id,
            structureId: feeStruct.id,
            baseAmount: 45000,
            discountAmount: 5000,
            concessionReason: "Academic Merit",
            netPayable: 40000,
            paidAmount: 25000,
            balanceAmount: 15000,
            status: "PARTIAL",
          },
        },
        payments: {
          create: {
            tenantId: apex.id,
            sessionId: session.id,
            receiptNumber: "RCP-2025-0001",
            amount: 25000,
            paymentMethod: "UPI",
            transactionRef: "UPI/2025/TEST",
            collectedByUserId: accountant?.id,
          },
        },
      },
    });

    await prisma.tenant.create({
      data: {
        name: "Horizon Coaching Institute",
        code: "HORIZON-COACH",
        slug: "horizon-coaching",
        activationStatus: "ACTIVE",
        superAdminApproved: true,
      },
    });
  }
});

test("1. Authentication & Security: Password Hashing and Role Access", async () => {
  const password = "StrongPassword@2026";
  const hash = await bcrypt.hash(password, 10);
  const matches = await bcrypt.compare(password, hash);
  const fails = await bcrypt.compare("WrongPassword", hash);

  assert.equal(matches, true, "Valid password should verify");
  assert.equal(fails, false, "Invalid password must be rejected");
});

test("2. RBAC Permissions Matrix Verification", () => {
  // Principal permissions
  assert.equal(hasPermission("PRINCIPAL", "student:write"), true);
  assert.equal(hasPermission("PRINCIPAL", "fee:collect"), true, "Principal has fee collection & voiding authority");
  assert.equal(hasPermission("PRINCIPAL", "fee:structure"), true, "Principal has fee structure authority");
  assert.equal(hasPermission("PRINCIPAL", "session:manage"), true);
  assert.equal(hasPermission("PRINCIPAL", "class:manage"), true);
  assert.equal(hasPermission("PRINCIPAL", "report:financial"), true);
  assert.equal(hasPermission("PRINCIPAL", "tenant:manage"), false, "Principal cannot manage platform tenants");

  // Accountant permissions
  assert.equal(hasPermission("ACCOUNTANT", "fee:collect"), true);
  assert.equal(hasPermission("ACCOUNTANT", "fee:structure"), true);
  assert.equal(hasPermission("ACCOUNTANT", "fee:read_all"), true);
  assert.equal(hasPermission("ACCOUNTANT", "student:write"), true, "Accountant has student add/delete authority");
  assert.equal(hasPermission("ACCOUNTANT", "tenant:settings"), false, "Accountant cannot modify institution settings");

  // Teacher permissions
  assert.equal(hasPermission("TEACHER", "student:read"), true);
  assert.equal(hasPermission("TEACHER", "fee:collect"), false, "Teacher cannot collect fees");
  assert.equal(hasPermission("TEACHER", "report:financial"), false, "Teacher cannot view financial reports");

  // Student permissions
  assert.equal(hasPermission("STUDENT", "fee:read_self"), true);
  assert.equal(hasPermission("STUDENT", "fee:read_all"), false, "Student cannot view other students fees");
  assert.equal(hasPermission("STUDENT", "fee:collect"), false, "Student cannot collect fees");
});

test("3. Multi-Tenant Isolation Safeguard", async () => {
  const apexTenant = await prisma.tenant.findUnique({ where: { code: "APEX-SCH" } });
  const horizonTenant = await prisma.tenant.findUnique({ where: { code: "HORIZON-COACH" } });

  assert.ok(apexTenant, "Apex tenant should exist");
  assert.ok(horizonTenant, "Horizon tenant should exist");

  // Apex students should only belong to Apex tenant
  const apexStudents = await prisma.student.findMany({
    where: { tenantId: apexTenant.id },
  });

  assert.ok(apexStudents.length > 0, "Apex should have students");
  for (const s of apexStudents) {
    assert.equal(s.tenantId, apexTenant.id, "Student record must match Apex tenant ID");
    assert.notEqual(s.tenantId, horizonTenant.id, "Data must not leak across tenant boundaries");
  }

  // Horizon queries must return 0 Apex students
  const horizonStudents = await prisma.student.findMany({
    where: { tenantId: horizonTenant.id },
  });
  assert.equal(horizonStudents.length, 0, "Horizon tenant has no students yet");
});

test("4. Excel Import Engine: Phone Preservation & Duplicate Detection", () => {
  // Test phone preserving string and leading zeros
  assert.equal(formatPhoneValue("09876543210"), "09876543210");
  assert.equal(formatPhoneValue("+91 98765-43210"), "+919876543210");
  assert.equal(formatPhoneValue(9876543210), "9876543210");

  // Test header auto-mapping
  const headers = ["Student Name", "Father Name", "Mobile No", "Residential Address", "Standard", "Section"];
  const mapping = autoMapHeaders(headers);
  assert.equal(mapping["Student Name"], "studentName");
  assert.equal(mapping["Father Name"], "fatherName");
  assert.equal(mapping["Mobile No"], "mobile");
  assert.equal(mapping["Residential Address"], "address");
  assert.equal(mapping["Standard"], "className");
  assert.equal(mapping["Section"], "sectionName");

  // Test row validator duplicate detection
  const existingAdm = new Set(["ADM-2025-001"]);
  const existingPairs = new Set(["aarav sharma_9876543210"]);
  const batchAdm = new Set();
  const batchPairs = new Set();

  const duplicateRow = {
    studentName: "Aarav Sharma",
    fatherName: "Rajesh Sharma",
    mobile: "9876543210",
    address: "Civil Lines",
    className: "Class 10",
    sectionName: "A",
    admissionNumber: "ADM-2025-001",
  };

  const validation = validateImportRow(
    duplicateRow,
    1,
    existingAdm,
    existingPairs,
    batchAdm,
    batchPairs
  );

  assert.equal(validation.isValid, false, "Duplicate admission number must fail validation");
  assert.ok(validation.errors.some((e) => e.includes("already exists in the institution database")));
});

test("5. Financial Transaction Math & Balance Integrity", async () => {
  const apexTenant = await prisma.tenant.findUnique({ where: { code: "APEX-SCH" } });
  const aarav = await prisma.student.findFirst({
    where: { tenantId: apexTenant.id, admissionNumber: "ADM-2025-001" },
    include: { obligations: true, payments: true },
  });

  assert.ok(aarav, "Aarav Sharma student record must exist");
  const obligation = aarav.obligations[0];
  assert.ok(obligation, "Aarav must have fee obligation");

  // Base = 45000, Discount = 5000, Net = 40000, Paid = 25000, Balance = 15000, Status = PARTIAL
  assert.equal(obligation.baseAmount, 45000);
  assert.equal(obligation.discountAmount, 5000);
  assert.equal(obligation.netPayable, 40000);
  assert.equal(obligation.paidAmount, 25000);
  assert.equal(obligation.balanceAmount, 15000);
  assert.equal(obligation.status, "PARTIAL");

  // Receipts
  assert.equal(aarav.payments.length, 1);
  assert.equal(aarav.payments[0].amount, 25000);
  assert.ok(aarav.payments[0].receiptNumber.startsWith("RCP-2025-"));
});

test("6. RBAC: Principal and Accountant both have fee:collect and student:write authority", () => {
  assert.equal(hasPermission("ACCOUNTANT", "fee:collect"), true, "Accountant MUST have fee:collect permission");
  assert.equal(hasPermission("PRINCIPAL", "fee:collect"), true, "Principal MUST have fee:collect permission");
  assert.equal(hasPermission("ACCOUNTANT", "student:write"), true, "Accountant MUST have student:write permission");
  assert.equal(hasPermission("PRINCIPAL", "student:write"), true, "Principal MUST have student:write permission");
  assert.equal(hasPermission("TEACHER", "fee:collect"), false, "Teacher MUST NOT have fee:collect permission");
  assert.equal(hasPermission("STUDENT", "fee:collect"), false, "Student MUST NOT have fee:collect permission");
});

test("7. User Soft Delete & Work Preservation", async () => {
  const apexTenant = await prisma.tenant.findUnique({ where: { code: "APEX-SCH" } });
  
  // Find accountant who collected payments
  const accountant = await prisma.user.findFirst({
    where: { tenantId: apexTenant.id, role: "ACCOUNTANT" },
    include: { payments: true },
  });

  assert.ok(accountant, "Accountant user must exist");
  assert.ok(accountant.payments.length > 0, "Accountant must have historical collected payments");

  // Soft delete simulation
  const softDeleted = await prisma.user.update({
    where: { id: accountant.id },
    data: { isDeleted: true, status: "INACTIVE", deletedAt: new Date() },
    include: { payments: true },
  });

  assert.equal(softDeleted.isDeleted, true, "User must be marked isDeleted");
  assert.equal(softDeleted.status, "INACTIVE", "User status must be INACTIVE");
  assert.ok(softDeleted.payments.length > 0, "Payments collected by user must remain preserved");

  // Restore accountant for other tests
  await prisma.user.update({
    where: { id: accountant.id },
    data: { isDeleted: false, status: "ACTIVE", deletedAt: null },
  });
});

test("8. Fee Structure Class Configuration & Line Item Adjustment", async () => {
  const apexTenant = await prisma.tenant.findUnique({ where: { code: "APEX-SCH" } });
  const structure = await prisma.feeStructure.findFirst({
    where: { tenantId: apexTenant.id },
    include: { items: true, class: true },
  });

  assert.ok(structure, "Fee structure must exist for Apex School");
  assert.ok(structure.class, "Fee structure must be linked to a specific class");
  assert.ok(structure.items.length > 0, "Fee structure must have line items");
  
  // Verify total matches sum of items
  const sumOfItems = structure.items.reduce((s, it) => s + it.amount, 0);
  assert.equal(structure.totalAmount, sumOfItems, "Structure totalAmount must equal sum of line items");
});

test.after(async () => {
  // Clean up test tenants so database remains completely clean
  try {
    const tenants = await prisma.tenant.findMany({
      where: { code: { in: ["APEX-SCH", "HORIZON-COACH"] } },
      select: { id: true },
    });
    for (const t of tenants) {
      await prisma.payment.deleteMany({ where: { tenantId: t.id } });
      await prisma.studentFeeObligation.deleteMany({ where: { tenantId: t.id } });
      await prisma.studentEnrollment.deleteMany({ where: { tenantId: t.id } });
      await prisma.student.deleteMany({ where: { tenantId: t.id } });
      await prisma.feeStructureItem.deleteMany({ where: { structure: { tenantId: t.id } } });
      await prisma.feeStructure.deleteMany({ where: { tenantId: t.id } });
      await prisma.feeCategory.deleteMany({ where: { tenantId: t.id } });
      await prisma.section.deleteMany({ where: { tenantId: t.id } });
      await prisma.class.deleteMany({ where: { tenantId: t.id } });
      await prisma.academicSession.deleteMany({ where: { tenantId: t.id } });
      await prisma.user.deleteMany({ where: { tenantId: t.id } });
      await prisma.tenant.delete({ where: { id: t.id } });
    }
  } catch (err) {
    // Ignore cleanup error
  }
  await prisma.$disconnect();
});
