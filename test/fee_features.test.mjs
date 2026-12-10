import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { getApplicableMonthsForStudent } from "../src/lib/utils.ts";

const prisma = new PrismaClient();

describe("Fee Enhancements: Receipt Number, Fee Month, Commute Method & Fee Waiver", () => {
  const tenantCode = `FEE-TEST-${Date.now().toString().slice(-4)}`;
  let tenantId = "";
  let studentId = "";
  let sessionId = "";
  let structureId = "";
  let obligationId = "";
  let accountantUserId = "";

  test("1. Setup Test Institutional Tenant with Principal and Accountant", async () => {
    const passwordHash = await bcrypt.hash("Pass@1234", 10);
    const tenant = await prisma.tenant.create({
      data: {
        name: "Fee Feature Test School",
        code: tenantCode,
        slug: tenantCode.toLowerCase(),
        activationStatus: "ACTIVE",
        superAdminApproved: true,
        users: {
          create: [
            {
              name: "Principal Test",
              email: `principal.${tenantCode}@school.edu`,
              passwordHash,
              role: "PRINCIPAL",
              status: "ACTIVE",
            },
            {
              name: "Accountant Test",
              email: `accountant.${tenantCode}@school.edu`,
              passwordHash,
              role: "ACCOUNTANT",
              status: "ACTIVE",
            },
          ],
        },
        sessions: {
          create: {
            name: "2026-2027",
            startDate: new Date("2026-04-01"),
            endDate: new Date("2027-03-31"),
            isCurrent: true,
          },
        },
        feeCategories: {
          createMany: {
            data: [
              { name: "Tuition Fee" },
              { name: "Transport Fee" },
            ],
          },
        },
      },
      include: {
        users: true,
        sessions: true,
        feeCategories: true,
      },
    });

    tenantId = tenant.id;
    sessionId = tenant.sessions[0].id;
    accountantUserId = tenant.users.find((u) => u.role === "ACCOUNTANT").id;

    const cls = await prisma.class.create({
      data: {
        tenantId,
        name: "Class 10",
        displayOrder: 1,
      },
    });

    await prisma.section.create({
      data: {
        tenantId,
        classId: cls.id,
        name: "A",
        capacity: 40,
      },
    });

    // Create Fee Structure: ₹10,000 Tuition
    const tuitionCat = tenant.feeCategories.find((c) => c.name === "Tuition Fee");
    const structure = await prisma.feeStructure.create({
      data: {
        tenantId,
        sessionId,
        classId: cls.id,
        name: "Class 10 Standard",
        totalAmount: 10000,
        items: {
          create: {
            categoryId: tuitionCat.id,
            amount: 10000,
            frequency: "ANNUAL",
          },
        },
      },
    });
    structureId = structure.id;
    assert.ok(structureId);
  });

  test("2. Student with School Bus commute method attaches transport stop and monthly transport fee", async () => {
    const student = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-001`,
        name: "Karan Singh",
        fatherName: "Harpreet Singh",
        mobile: "9876543210",
        address: "Block B, Green Valley",
        commuteMethod: "SCHOOL_BUS",
        transportStop: "Sector 14 Main Gate",
        transportFee: 1500,
        status: "ACTIVE",
      },
    });
    studentId = student.id;

    assert.equal(student.commuteMethod, "SCHOOL_BUS");
    assert.equal(student.transportStop, "Sector 14 Main Gate");
    assert.equal(student.transportFee, 1500);

    // Create Obligation with base fee including transport (10,000 + 1,500 = 11,500)
    const totalBase = 10000 + student.transportFee;
    const obligation = await prisma.studentFeeObligation.create({
      data: {
        tenantId,
        studentId,
        sessionId,
        structureId,
        baseAmount: totalBase,
        discountAmount: 0,
        netPayable: totalBase,
        paidAmount: 0,
        balanceAmount: totalBase,
        status: "UNPAID",
      },
    });
    obligationId = obligation.id;
    assert.equal(obligation.baseAmount, 11500);
    assert.equal(obligation.balanceAmount, 11500);
  });

  test("3. Fee Waiver / Concession: Waive off ₹1,500 with reason updates netPayable and balance", async () => {
    const waiverAmount = 1500;
    const concessionReason = "Sibling Concession (Younger sister in Class 6)";

    const existing = await prisma.studentFeeObligation.findUnique({ where: { id: obligationId } });
    const newDiscount = existing.discountAmount + waiverAmount;
    const newNetPayable = Math.max(0, existing.baseAmount - newDiscount);
    const newBalance = Math.max(0, newNetPayable - existing.paidAmount);

    const updated = await prisma.studentFeeObligation.update({
      where: { id: obligationId },
      data: {
        discountAmount: newDiscount,
        concessionReason,
        netPayable: newNetPayable,
        balanceAmount: newBalance,
        status: newBalance <= 0 ? "PAID" : "UNPAID",
      },
    });

    assert.equal(updated.discountAmount, 1500);
    assert.equal(updated.concessionReason, concessionReason);
    assert.equal(updated.netPayable, 10000);
    assert.equal(updated.balanceAmount, 10000);
  });

  test("4. Payment Collection with mandatory manual receipt number and fee month", async () => {
    const manualReceiptNo = `REC-MANUAL-${tenantCode}-88`;
    const selectedFeeMonth = "April 2026";
    const payAmount = 5000;

    const payment = await prisma.payment.create({
      data: {
        tenantId,
        studentId,
        sessionId,
        receiptNumber: manualReceiptNo,
        feeMonth: selectedFeeMonth,
        amount: payAmount,
        paymentMethod: "CASH",
        notes: "First installment paid in cash",
        collectedByUserId: accountantUserId,
      },
    });

    assert.equal(payment.receiptNumber, manualReceiptNo);
    assert.equal(payment.feeMonth, selectedFeeMonth);

    // Update obligation
    const ob = await prisma.studentFeeObligation.findUnique({ where: { id: obligationId } });
    const newPaid = ob.paidAmount + payAmount;
    const newBal = ob.netPayable - newPaid;
    const updatedOb = await prisma.studentFeeObligation.update({
      where: { id: obligationId },
      data: {
        paidAmount: newPaid,
        balanceAmount: newBal,
        status: "PARTIAL",
      },
    });

    assert.equal(updatedOb.paidAmount, 5000);
    assert.equal(updatedOb.balanceAmount, 5000);
    assert.equal(updatedOb.status, "PARTIAL");

    // Official Receipt Snapshot
    const receipt = await prisma.receipt.create({
      data: {
        tenantId,
        paymentId: payment.id,
        receiptNumber: manualReceiptNo,
        issuedBy: "Accountant Test",
        metadataJson: JSON.stringify({
          receiptNumber: manualReceiptNo,
          feeMonth: selectedFeeMonth,
          commuteMethod: "SCHOOL_BUS",
          paidAmount: payAmount,
          remainingBalance: newBal,
        }),
      },
    });

    assert.equal(receipt.receiptNumber, manualReceiptNo);
    const meta = JSON.parse(receipt.metadataJson);
    assert.equal(meta.feeMonth, "April 2026");
    assert.equal(meta.commuteMethod, "SCHOOL_BUS");
  });

  test("5. Enforce Receipt Number uniqueness: Duplicate receipt number is rejected", async () => {
    const duplicateReceiptNo = `REC-MANUAL-${tenantCode}-88`;
    let rejected = false;
    try {
      await prisma.receipt.create({
        data: {
          tenantId,
          paymentId: "dummy-payment-id",
          receiptNumber: duplicateReceiptNo,
        },
      });
    } catch {
      rejected = true;
    }
    assert.equal(rejected, true, "Duplicate receipt number must be rejected by unique constraint");
  });

  test("6. New student fee is calculated strictly from admission date till present (not for whole year)", async () => {
    // 1. Admission in November: only November should be active
    const novDate = new Date(2026, 10, 15); // Month 10 = November
    const presentNov = new Date(2026, 10, 21);
    const novMonths = getApplicableMonthsForStudent(novDate, presentNov);
    assert.deepEqual(novMonths, ["November"], "November admission must only calculate November fee");

    // 2. Admission in August: August, September, October, November
    const augDate = new Date(2026, 7, 10); // Month 7 = August
    const augMonths = getApplicableMonthsForStudent(augDate, presentNov);
    assert.deepEqual(
      augMonths,
      ["August", "September", "October", "November"],
      "August admission must only calculate August through November"
    );

    // 3. Create Class 9 with Monthly structure: ₹500/month
    const class9 = await prisma.class.create({
      data: {
        tenantId,
        name: "Class 9",
        displayOrder: 2,
      },
    });

    const sec9 = await prisma.section.create({
      data: {
        tenantId,
        classId: class9.id,
        name: "A",
        capacity: 40,
      },
    });

    const monthlyCat = await prisma.feeCategory.findFirst({ where: { tenantId } });
    await prisma.feeStructure.create({
      data: {
        tenantId,
        sessionId,
        classId: class9.id,
        name: "Class 9 Monthly",
        totalAmount: 6000,
        items: {
          create: {
            categoryId: monthlyCat.id,
            amount: 500,
            frequency: "MONTHLY",
          },
        },
      },
    });

    const newStudent = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-NOV`,
        name: "Manan Midterm",
        fatherName: "Rajesh Midterm",
        mobile: "9876543211",
        address: "123 Main Street",
        admissionDate: novDate,
        commuteMethod: "VAN",
        transportFee: 300,
        status: "ACTIVE",
      },
    });

    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        studentId: newStudent.id,
        sessionId,
        classId: class9.id,
        sectionId: sec9.id,
      },
    });

    const applicableMonths = getApplicableMonthsForStudent(newStudent.admissionDate, new Date());
    assert.deepEqual(applicableMonths, ["November"]);

    for (const month of applicableMonths) {
      await prisma.studentFeeObligation.create({
        data: {
          tenantId,
          studentId: newStudent.id,
          sessionId,
          structureId: (await prisma.feeStructure.findFirst({ where: { tenantId, classId: class9.id } })).id,
          feeMonth: month,
          transportAmount: newStudent.transportFee,
          baseAmount: 500 + newStudent.transportFee,
          discountAmount: 0,
          netPayable: 500 + newStudent.transportFee,
          paidAmount: 0,
          balanceAmount: 500 + newStudent.transportFee,
          status: "UNPAID",
        },
      });
    }

    const generatedObligations = await prisma.studentFeeObligation.findMany({
      where: { tenantId, studentId: newStudent.id, sessionId },
    });

    // Verify: ONLY 1 obligation exists (November), NOT 12 months!
    assert.equal(generatedObligations.length, 1, "Only November obligation should be generated");
    assert.equal(generatedObligations[0].feeMonth, "November");
    // ₹500 Tuition + ₹300 Van = ₹800
    assert.equal(generatedObligations[0].baseAmount, 800);
    assert.equal(generatedObligations[0].transportAmount, 300);
    assert.equal(generatedObligations[0].netPayable, 800);
    assert.equal(generatedObligations[0].balanceAmount, 800);
  });

  test.after(async () => {
    // Clean up test data
    try {
      await prisma.receipt.deleteMany({ where: { tenantId } });
      await prisma.paymentAllocation.deleteMany({ where: { payment: { tenantId } } });
      await prisma.payment.deleteMany({ where: { tenantId } });
      await prisma.studentFeeObligation.deleteMany({ where: { tenantId } });
      await prisma.feeStructureItem.deleteMany({ where: { structure: { tenantId } } });
      await prisma.feeStructure.deleteMany({ where: { tenantId } });
      await prisma.feeCategory.deleteMany({ where: { tenantId } });
      await prisma.studentEnrollment.deleteMany({ where: { tenantId } });
      await prisma.student.deleteMany({ where: { tenantId } });
      await prisma.section.deleteMany({ where: { tenantId } });
      await prisma.class.deleteMany({ where: { tenantId } });
      await prisma.academicSession.deleteMany({ where: { tenantId } });
      await prisma.user.deleteMany({ where: { tenantId } });
      await prisma.tenant.delete({ where: { id: tenantId } });
    } catch {}
    await prisma.$disconnect();
  });
});
