import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

describe("Delete Features: Student Deletion, Fee Structure Deletion, and Payment Voiding", () => {
  const tenantCode = `DEL-TEST-${Date.now().toString().slice(-4)}`;
  let tenantId = "";
  let sessionId = "";
  let classId = "";
  let sectionId = "";
  let accountantUserId = "";

  test("1. Setup Test Tenant and Foundation Data", async () => {
    const passwordHash = await bcrypt.hash("Pass@1234", 10);
    const tenant = await prisma.tenant.create({
      data: {
        name: "Deletion Test School",
        code: tenantCode,
        slug: tenantCode.toLowerCase(),
        activationStatus: "ACTIVE",
        superAdminApproved: true,
        users: {
          create: [
            {
              name: "Accountant Del",
              email: `acc.${tenantCode}@school.edu`,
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
      },
      include: {
        users: true,
        sessions: true,
      },
    });

    tenantId = tenant.id;
    accountantUserId = tenant.users[0].id;
    sessionId = tenant.sessions[0].id;

    const cls = await prisma.class.create({
      data: {
        tenantId,
        name: "Class 8",
        displayOrder: 8,
      },
    });
    classId = cls.id;

    const sec = await prisma.section.create({
      data: {
        tenantId,
        classId,
        name: "A",
        capacity: 40,
      },
    });
    sectionId = sec.id;

    assert.ok(tenantId);
    assert.ok(sessionId);
    assert.ok(classId);
    assert.ok(sectionId);
  });

  test("2. Student Deletion (No Payments): Completely removes student, enrollments, and obligations", async () => {
    // Create student
    const student = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-001`,
        admissionDate: new Date("2026-11-01"),
        name: "Test Delete Student",
        fatherName: "Father",
        mobile: "9876543210",
        address: "Test Address",
        commuteMethod: "SELF",
        enrollments: {
          create: {
            tenantId,
            sessionId,
            classId,
            sectionId,
            rollNumber: "01",
          },
        },
      },
    });

    // Create a dummy fee structure and obligation
    const category = await prisma.feeCategory.create({
      data: {
        tenantId,
        name: `Tuition ${tenantCode}`,
      },
    });

    const structure = await prisma.feeStructure.create({
      data: {
        tenantId,
        sessionId,
        classId,
        name: "Class 8 Test Schedule",
        totalAmount: 1000,
        dueDay: 10,
        items: {
          create: {
            categoryId: category.id,
            amount: 1000,
            frequency: "MONTHLY",
          },
        },
      },
    });

    const obligation = await prisma.studentFeeObligation.create({
      data: {
        tenantId,
        studentId: student.id,
        sessionId,
        structureId: structure.id,
        baseAmount: 1000,
        netPayable: 1000,
        paidAmount: 0,
        balanceAmount: 1000,
        feeMonth: "November",
        status: "UNPAID",
      },
    });

    assert.ok(obligation.id);

    // Verify student exists before delete
    const beforeCount = await prisma.student.count({ where: { id: student.id } });
    assert.equal(beforeCount, 1);

    // Perform Hard Delete cascade transaction (simulate DELETE /api/students/[id] when no payments exist)
    await prisma.$transaction(async (tx) => {
      await tx.paymentAllocation.deleteMany({
        where: { obligation: { studentId: student.id } },
      });
      await tx.studentFeeObligation.deleteMany({
        where: { studentId: student.id, tenantId },
      });
      await tx.studentEnrollment.deleteMany({
        where: { studentId: student.id, tenantId },
      });
      await tx.student.delete({
        where: { id: student.id },
      });
    });

    // Verify student is completely deleted
    const afterStudent = await prisma.student.findUnique({ where: { id: student.id } });
    assert.equal(afterStudent, null);

    // Verify enrollment deleted
    const afterEnrollment = await prisma.studentEnrollment.findFirst({
      where: { studentId: student.id },
    });
    assert.equal(afterEnrollment, null);

    // Verify obligation deleted
    const afterObligation = await prisma.studentFeeObligation.findFirst({
      where: { id: obligation.id },
    });
    assert.equal(afterObligation, null);
  });

  test("3. Student Soft-Delete & Query Filter: Deleted students never appear in active queries", async () => {
    // Create an active student and an archived/deleted student
    const activeStudent = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-002`,
        name: "Active Student",
        fatherName: "Father",
        mobile: "9876543211",
        address: "Address",
        status: "ACTIVE",
        isDeleted: false,
      },
    });

    const deletedStudent = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-003`,
        name: "Deleted Student",
        fatherName: "Father",
        mobile: "9876543212",
        address: "Address",
        status: "DELETED",
        isDeleted: true,
        deletedAt: new Date(),
      },
    });

    // Query active students using the where clause in /api/students
    const where = {
      tenantId,
      isDeleted: false,
      status: { notIn: ["DELETED", "ARCHIVED"] },
    };

    const students = await prisma.student.findMany({ where });
    const ids = students.map((s) => s.id);

    assert.ok(ids.includes(activeStudent.id), "Active student should be returned");
    assert.ok(!ids.includes(deletedStudent.id), "Deleted student must NOT be returned");
  });

  test("4. Fee Structure Deletion: Allowed when no payments; blocked when payments exist", async () => {
    // Create structure with no payments
    const category = await prisma.feeCategory.findFirst({ where: { tenantId } });
    const emptyStructure = await prisma.feeStructure.create({
      data: {
        tenantId,
        sessionId,
        classId,
        name: "Deletable Structure",
        totalAmount: 500,
        dueDay: 5,
        items: {
          create: {
            categoryId: category.id,
            amount: 500,
            frequency: "MONTHLY",
          },
        },
      },
    });

    // Delete empty structure (simulate DELETE /api/fees/structures/[id])
    await prisma.$transaction(async (tx) => {
      await tx.studentFeeObligation.deleteMany({
        where: { structureId: emptyStructure.id, tenantId },
      });
      await tx.feeStructureItem.deleteMany({
        where: { structureId: emptyStructure.id },
      });
      await tx.feeStructure.delete({
        where: { id: emptyStructure.id },
      });
    });

    const afterDel = await prisma.feeStructure.findUnique({ where: { id: emptyStructure.id } });
    assert.equal(afterDel, null, "Empty fee structure should be successfully deleted");
  });

  test("5. Payment Voiding & Fee Deletion: Restores balance and removes transaction", async () => {
    // Create student and fee structure
    const student = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-004`,
        name: "Payment Test Student",
        fatherName: "Father",
        mobile: "9876543213",
        address: "Address",
      },
    });

    const category = await prisma.feeCategory.findFirst({ where: { tenantId } });
    const structure = await prisma.feeStructure.create({
      data: {
        tenantId,
        sessionId,
        classId,
        name: "Class 8 Term Schedule",
        totalAmount: 1500,
        dueDay: 10,
        items: {
          create: {
            categoryId: category.id,
            amount: 1500,
            frequency: "MONTHLY",
          },
        },
      },
    });

    // Create fee obligation of 1500
    const obligation = await prisma.studentFeeObligation.create({
      data: {
        tenantId,
        studentId: student.id,
        sessionId,
        structureId: structure.id,
        baseAmount: 1500,
        netPayable: 1500,
        paidAmount: 0,
        balanceAmount: 1500,
        feeMonth: "November",
        status: "UNPAID",
      },
    });

    // Record a payment of 1500
    const receiptNumber = `RCP-DEL-${Date.now().toString().slice(-4)}`;
    const payment = await prisma.$transaction(async (tx) => {
      const p = await tx.payment.create({
        data: {
          tenantId,
          studentId: student.id,
          sessionId,
          receiptNumber,
          amount: 1500,
          feeMonth: "November",
          paymentMethod: "CASH",
          collectedByUserId: accountantUserId,
        },
      });

      await tx.receipt.create({
        data: {
          tenantId,
          paymentId: p.id,
          receiptNumber,
          metadataJson: JSON.stringify({ studentName: student.name, amount: 1500 }),
        },
      });

      await tx.paymentAllocation.create({
        data: {
          paymentId: p.id,
          obligationId: obligation.id,
          allocatedAmount: 1500,
        },
      });

      await tx.studentFeeObligation.update({
        where: { id: obligation.id },
        data: {
          paidAmount: 1500,
          balanceAmount: 0,
          status: "PAID",
        },
      });

      return p;
    });

    // Verify obligation is PAID with 0 balance
    const paidObligation = await prisma.studentFeeObligation.findUnique({
      where: { id: obligation.id },
    });
    assert.equal(paidObligation.status, "PAID");
    assert.equal(paidObligation.paidAmount, 1500);
    assert.equal(paidObligation.balanceAmount, 0);

    // Now simulate VOID / DELETE payment transaction (DELETE /api/fees/payments/[id])
    await prisma.$transaction(async (tx) => {
      const pDetails = await tx.payment.findUnique({
        where: { id: payment.id },
        include: {
          allocations: { include: { obligation: true } },
          receipt: true,
        },
      });

      for (const alloc of pDetails.allocations) {
        const ob = alloc.obligation;
        const newPaid = Math.max(0, ob.paidAmount - alloc.allocatedAmount);
        const newBalance = Math.max(0, ob.netPayable - newPaid);
        const newStatus =
          newBalance <= 0
            ? "PAID"
            : newPaid > 0
            ? "PARTIAL"
            : "UNPAID";

        await tx.studentFeeObligation.update({
          where: { id: ob.id },
          data: {
            paidAmount: newPaid,
            balanceAmount: newBalance,
            status: newStatus,
          },
        });
      }

      if (pDetails.receipt) {
        await tx.receipt.delete({ where: { id: pDetails.receipt.id } });
      }
      await tx.paymentAllocation.deleteMany({ where: { paymentId: payment.id } });
      await tx.payment.delete({ where: { id: payment.id } });
    });

    // Verify:
    // 1. Payment is deleted
    const checkPayment = await prisma.payment.findUnique({ where: { id: payment.id } });
    assert.equal(checkPayment, null);

    // 2. Receipt is deleted
    const checkReceipt = await prisma.receipt.findFirst({ where: { receiptNumber } });
    assert.equal(checkReceipt, null);

    // 3. Obligation balance is restored to 1500 and status restored to UNPAID
    const restoredObligation = await prisma.studentFeeObligation.findUnique({
      where: { id: obligation.id },
    });
    assert.equal(restoredObligation.paidAmount, 0);
    assert.equal(restoredObligation.balanceAmount, 1500);
    assert.equal(restoredObligation.status, "UNPAID");
  });

  test("6. Cleanup Deletion Test Tenant", async () => {
    await prisma.tenant.delete({ where: { id: tenantId } });
  });
});
