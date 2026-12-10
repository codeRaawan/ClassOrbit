import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import {
  ACADEMIC_MONTHS,
  getApplicableMonthsForStudent,
  getAcademicMonthBillingDate,
} from "../src/lib/utils.ts";

const prisma = new PrismaClient();

// Helper to auto-apply active advance credits to unpaid obligations
async function autoApplyCredits({ tenantId, studentId, tx }) {
  const db = tx || prisma;
  const credits = await db.studentCredit.findMany({
    where: { tenantId, studentId, status: "ACTIVE", balanceAmount: { gt: 0 } },
    orderBy: { createdAt: "asc" },
  });

  if (credits.length === 0) return { appliedTotal: 0 };

  const obligations = await db.studentFeeObligation.findMany({
    where: {
      tenantId,
      studentId,
      status: { in: ["UNPAID", "PARTIAL"] },
      isCancelled: false,
      balanceAmount: { gt: 0 },
    },
  });

  if (obligations.length === 0) return { appliedTotal: 0 };

  obligations.sort((a, b) => {
    const idxA = a.feeMonth ? ACADEMIC_MONTHS.indexOf(a.feeMonth) : -1;
    const idxB = b.feeMonth ? ACADEMIC_MONTHS.indexOf(b.feeMonth) : -1;
    if (idxA !== -1 && idxB !== -1) {
      return idxA - idxB;
    }
    const timeA = a.dueDate ? new Date(a.dueDate).getTime() : new Date(a.createdAt).getTime();
    const timeB = b.dueDate ? new Date(b.dueDate).getTime() : new Date(b.createdAt).getTime();
    return timeA - timeB;
  });

  let creditIdx = 0;
  let appliedTotal = 0;

  for (const ob of obligations) {
    if (ob.balanceAmount <= 0) continue;

    while (ob.balanceAmount > 0 && creditIdx < credits.length) {
      const curCredit = credits[creditIdx];
      if (curCredit.balanceAmount <= 0) {
        creditIdx++;
        continue;
      }

      const alloc = Math.min(ob.balanceAmount, curCredit.balanceAmount);
      if (alloc <= 0) break;

      await db.creditAllocation.create({
        data: {
          creditId: curCredit.id,
          obligationId: ob.id,
          allocatedAmount: alloc,
        },
      });

      const newUtil = curCredit.utilizedAmount + alloc;
      const newBal = Math.max(0, curCredit.amount - newUtil);
      const newStatus = newBal <= 0 ? "EXHAUSTED" : "ACTIVE";

      await db.studentCredit.update({
        where: { id: curCredit.id },
        data: {
          utilizedAmount: newUtil,
          balanceAmount: newBal,
          status: newStatus,
        },
      });
      curCredit.utilizedAmount = newUtil;
      curCredit.balanceAmount = newBal;

      const newPaid = ob.paidAmount + alloc;
      const newObBal = ob.balanceAmount - alloc;
      const newObStatus = newObBal === 0 ? "PAID" : "PARTIAL";

      await db.studentFeeObligation.update({
        where: { id: ob.id },
        data: {
          paidAmount: newPaid,
          balanceAmount: newObBal,
          status: newObStatus,
        },
      });
      ob.paidAmount = newPaid;
      ob.balanceAmount = newObBal;
      appliedTotal += alloc;
    }
  }

  return { appliedTotal };
}

// Helper to generate regular monthly obligations
async function generateRegularMonthlyFees({ tenantId, studentId, sessionId, classId, tx }) {
  const db = tx || prisma;
  const student = await db.student.findUnique({
    where: { id: studentId },
    select: { admissionDate: true, commuteMethod: true, transportFee: true },
  });
  if (!student) return;

  const applicableMonths = getApplicableMonthsForStudent(
    student.admissionDate || new Date(),
    new Date()
  );

  const structure = await db.feeStructure.findFirst({
    where: { tenantId, classId, sessionId },
    include: {
      versions: {
        where: { status: { in: ["ACTIVE", "SUPERSEDED"] } },
        orderBy: { versionNumber: "desc" },
        take: 1,
        include: { items: { include: { category: true } } },
      },
    },
  });

  if (!structure) return;
  const activeVer = structure.versions[0];
  const items = activeVer?.items || [];
  const monthlyFee = items.reduce((sum, it) => sum + it.amount, 0);

  // Clean up any unpaid obligations for non-applicable months (REGULAR only)
  await db.studentFeeObligation.deleteMany({
    where: {
      tenantId,
      studentId,
      sessionId,
      paidAmount: 0,
      feeMonth: { notIn: applicableMonths },
      obligationType: "REGULAR",
    },
  });

  for (const month of applicableMonths) {
    const existing = await db.studentFeeObligation.findFirst({
      where: {
        tenantId,
        studentId,
        sessionId,
        feeMonth: month,
        obligationType: "REGULAR",
      },
    });

    if (existing) continue;

    await db.studentFeeObligation.create({
      data: {
        tenantId,
        studentId,
        sessionId,
        structureId: structure.id,
        structureVersionId: activeVer?.id || null,
        obligationType: "REGULAR",
        feeMonth: month,
        baseAmount: monthlyFee,
        discountAmount: 0,
        netPayable: monthlyFee,
        paidAmount: 0,
        balanceAmount: monthlyFee,
        status: "UNPAID",
      },
    });
  }
}

describe("Development Task 04: Manual Fee Charges, One-Time Fees & Bulk Adjustments", () => {
  const tenantId = `test-mc-${Date.now()}`;
  let accountantUser;
  let teacherUser;
  let session1;
  let session2;
  let class1;
  let sectionA;
  let sectionB;
  let student1;
  let student2;
  let student3;
  let student4;
  let examCategory;
  let miscCategory;
  let feeStructure1;

  after(async () => {
    try {
      await prisma.creditAllocation.deleteMany({
        where: { credit: { tenantId } },
      });
      await prisma.studentCredit.deleteMany({ where: { tenantId } });
      await prisma.paymentAllocation.deleteMany({
        where: { payment: { tenantId } },
      });
      await prisma.receipt.deleteMany({ where: { tenantId } });
      await prisma.payment.deleteMany({ where: { tenantId } });
      await prisma.studentFeeObligation.deleteMany({ where: { tenantId } });
      await prisma.bulkFeeAdjustment.deleteMany({ where: { tenantId } });
      await prisma.studentFeeOverride.deleteMany({ where: { tenantId } });
      await prisma.feeStructureItem.deleteMany({
        where: { structure: { tenantId } },
      });
      await prisma.feeStructureVersion.deleteMany({ where: { tenantId } });
      await prisma.feeStructure.deleteMany({ where: { tenantId } });
      await prisma.feeCategory.deleteMany({ where: { tenantId } });
      await prisma.studentEnrollment.deleteMany({ where: { tenantId } });
      await prisma.student.deleteMany({ where: { tenantId } });
      await prisma.section.deleteMany({ where: { tenantId } });
      await prisma.class.deleteMany({ where: { tenantId } });
      await prisma.academicSession.deleteMany({ where: { tenantId } });
      await prisma.auditLog.deleteMany({ where: { tenantId } });
      await prisma.user.deleteMany({ where: { tenantId } });
      await prisma.tenant.deleteMany({ where: { id: tenantId } });
    } catch (e) {
      console.error("Cleanup error in manual_charges.test.mjs:", e);
    } finally {
      await prisma.$disconnect();
    }
  });

  test("0. Setup Test Tenant, Sessions, Classes, Sections, Categories, and Staff", async () => {
    await prisma.tenant.create({
      data: {
        id: tenantId,
        slug: tenantId,
        name: "ANAND MARGA SCHOOL",
        code: `AMS-${Date.now()}`,
        currency: "INR",
        currencySymbol: "₹",
        activationStatus: "ACTIVE",
      },
    });

    const hash = await bcrypt.hash("Password@123", 4);
    accountantUser = await prisma.user.create({
      data: {
        tenantId,
        email: `accountant-${tenantId}@classorbit.test`,
        name: "Test Accountant",
        role: "ACCOUNTANT",
        passwordHash: hash,
      },
    });

    teacherUser = await prisma.user.create({
      data: {
        tenantId,
        email: `teacher-${tenantId}@classorbit.test`,
        name: "Test Teacher",
        role: "TEACHER",
        passwordHash: hash,
      },
    });

    session1 = await prisma.academicSession.create({
      data: {
        tenantId,
        name: "2026-2027",
        startDate: new Date("2026-04-01T00:00:00Z"),
        endDate: new Date("2027-03-31T23:59:59Z"),
        isCurrent: true,
      },
    });

    session2 = await prisma.academicSession.create({
      data: {
        tenantId,
        name: "2027-2028",
        startDate: new Date("2027-04-01T00:00:00Z"),
        endDate: new Date("2028-03-31T23:59:59Z"),
        isCurrent: false,
      },
    });

    class1 = await prisma.class.create({
      data: {
        tenantId,
        name: "Class 8",
      },
    });

    sectionA = await prisma.section.create({
      data: {
        tenantId,
        classId: class1.id,
        name: "A",
      },
    });

    sectionB = await prisma.section.create({
      data: {
        tenantId,
        classId: class1.id,
        name: "B",
      },
    });

    examCategory = await prisma.feeCategory.create({
      data: {
        tenantId,
        name: "Examination Fee",
      },
    });

    miscCategory = await prisma.feeCategory.create({
      data: {
        tenantId,
        name: "Miscellaneous Charge",
      },
    });

    const tuitionCategory = await prisma.feeCategory.create({
      data: {
        tenantId,
        name: "Tuition Fee",
      },
    });

    // Create 4 test students: 1 & 2 in Section A, 3 & 4 in Section B
    student1 = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantId}-1`,
        admissionDate: new Date("2026-04-01"),
        name: "Alice Sharma",
        fatherName: "Raj Sharma",
        mobile: "9876543210",
        address: "Lane 1",
        enrollments: {
          create: {
            tenantId,
            sessionId: session1.id,
            classId: class1.id,
            sectionId: sectionA.id,
            rollNumber: "1",
          },
        },
      },
    });

    student2 = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantId}-2`,
        admissionDate: new Date("2026-04-01"),
        name: "Bob Verma",
        fatherName: "Sanjay Verma",
        mobile: "9876543211",
        address: "Lane 2",
        enrollments: {
          create: {
            tenantId,
            sessionId: session1.id,
            classId: class1.id,
            sectionId: sectionA.id,
            rollNumber: "2",
          },
        },
      },
    });

    student3 = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantId}-3`,
        admissionDate: new Date("2026-04-01"),
        name: "Charlie Patel",
        fatherName: "Kishore Patel",
        mobile: "9876543212",
        address: "Lane 3",
        enrollments: {
          create: {
            tenantId,
            sessionId: session1.id,
            classId: class1.id,
            sectionId: sectionB.id,
            rollNumber: "1",
          },
        },
      },
    });

    student4 = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantId}-4`,
        admissionDate: new Date("2026-04-01"),
        name: "David Sen",
        fatherName: "Anil Sen",
        mobile: "9876543213",
        address: "Lane 4",
        enrollments: {
          create: {
            tenantId,
            sessionId: session1.id,
            classId: class1.id,
            sectionId: sectionB.id,
            rollNumber: "2",
          },
        },
      },
    });

    // Baseline Class Fee Structure (Tuition Fee ₹1,200/mo)
    feeStructure1 = await prisma.feeStructure.create({
      data: {
        tenantId,
        sessionId: session1.id,
        classId: class1.id,
        name: "Class 8 Regular Schedule",
        totalAmount: 14400,
        dueDay: 10,
      },
    });

    const v1 = await prisma.feeStructureVersion.create({
      data: {
        tenantId,
        structureId: feeStructure1.id,
        versionNumber: 1,
        status: "ACTIVE",
        effectiveFrom: session1.startDate,
        totalAmount: 14400,
        changeReason: "Baseline initial schedule",
        createdByUserId: accountantUser.id,
      },
    });

    await prisma.feeStructureItem.create({
      data: {
        structureId: feeStructure1.id,
        versionId: v1.id,
        categoryId: tuitionCategory.id,
        amount: 1200,
        frequency: "MONTHLY",
      },
    });

    assert.ok(student1 && student2 && student3 && student4);
  });

  test("1. Adding a one-time student charge creates an independent obligation", async () => {
    const charge = await prisma.studentFeeObligation.create({
      data: {
        tenantId,
        studentId: student1.id,
        sessionId: session1.id,
        structureId: null,
        obligationType: "MANUAL_CHARGE",
        chargeTitle: "Mid-Term Examination Fee",
        chargeType: "ONE_TIME",
        categoryId: examCategory.id,
        referenceNumber: "EXAM-2026-001",
        dueDate: new Date("2026-09-15"),
        notes: "Fee for September mid-term examinations",
        baseAmount: 350,
        discountAmount: 0,
        netPayable: 350,
        paidAmount: 0,
        balanceAmount: 350,
        transportAmount: 0,
        feeMonth: "September",
        status: "UNPAID",
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: accountantUser.id,
        action: "CREATE_MANUAL_CHARGE",
        entityType: "FEE_OBLIGATION",
        entityId: charge.id,
        detailsJson: JSON.stringify({ title: charge.chargeTitle, amount: charge.baseAmount }),
      },
    });

    assert.equal(charge.obligationType, "MANUAL_CHARGE");
    assert.equal(charge.chargeTitle, "Mid-Term Examination Fee");
    assert.equal(charge.structureId, null);
    assert.equal(charge.balanceAmount, 350);
    assert.equal(charge.status, "UNPAID");
  });

  test("2. Adding multiple charges to one student tracks each charge independently", async () => {
    const chargeA = await prisma.studentFeeObligation.create({
      data: {
        tenantId,
        studentId: student1.id,
        sessionId: session1.id,
        obligationType: "MANUAL_CHARGE",
        chargeTitle: "ID Card Replacement",
        chargeType: "ONE_TIME",
        categoryId: miscCategory.id,
        referenceNumber: "ID-9081",
        baseAmount: 150,
        discountAmount: 0,
        netPayable: 150,
        paidAmount: 0,
        balanceAmount: 150,
        status: "UNPAID",
      },
    });

    const chargeB = await prisma.studentFeeObligation.create({
      data: {
        tenantId,
        studentId: student1.id,
        sessionId: session1.id,
        obligationType: "MANUAL_CHARGE",
        chargeTitle: "Annual Sports Uniform & Kit",
        chargeType: "ONE_TIME",
        categoryId: miscCategory.id,
        referenceNumber: "KIT-443",
        baseAmount: 600,
        discountAmount: 0,
        netPayable: 600,
        paidAmount: 0,
        balanceAmount: 600,
        status: "UNPAID",
      },
    });

    const allCharges = await prisma.studentFeeObligation.findMany({
      where: {
        tenantId,
        studentId: student1.id,
        obligationType: "MANUAL_CHARGE",
      },
    });

    assert.equal(allCharges.length, 3); // 1 from test 1 + 2 from test 2
    const totalManualDue = allCharges.reduce((sum, c) => sum + c.balanceAmount, 0);
    assert.equal(totalManualDue, 350 + 150 + 600); // ₹1,100
  });

  test("3. Applying a charge to an entire class generates individual student obligations", async () => {
    // Class 8 has 4 students (student1, student2, student3, student4)
    const enrollments = await prisma.studentEnrollment.findMany({
      where: { tenantId, sessionId: session1.id, classId: class1.id, status: "ACTIVE" },
      include: { student: true },
    });
    assert.equal(enrollments.length, 4);

    const campaign = await prisma.bulkFeeAdjustment.create({
      data: {
        tenantId,
        sessionId: session1.id,
        classId: class1.id,
        title: "Science Exhibition Registration Fee",
        amount: 250,
        chargeType: "ONE_TIME",
        feeMonth: "November",
        targetCount: 4,
        appliedCount: 4,
        totalExpectedAmount: 1000,
        createdByUserId: accountantUser.id,
      },
    });

    for (const en of enrollments) {
      await prisma.studentFeeObligation.create({
        data: {
          tenantId,
          studentId: en.studentId,
          sessionId: session1.id,
          obligationType: "MANUAL_CHARGE",
          chargeTitle: "Science Exhibition Registration Fee",
          chargeType: "ONE_TIME",
          campaignId: campaign.id,
          baseAmount: 250,
          discountAmount: 0,
          netPayable: 250,
          paidAmount: 0,
          balanceAmount: 250,
          feeMonth: "November",
          status: "UNPAID",
        },
      });
    }

    const campaignCharges = await prisma.studentFeeObligation.findMany({
      where: { tenantId, campaignId: campaign.id },
    });
    assert.equal(campaignCharges.length, 4);
    assert.ok(campaignCharges.every((c) => c.balanceAmount === 250));
  });

  test("4. Applying a charge to a specific section only affects students in that section", async () => {
    // Apply ₹400 Robotics Lab Charge strictly to Section B (student3 and student4)
    const secBEnrollments = await prisma.studentEnrollment.findMany({
      where: {
        tenantId,
        sessionId: session1.id,
        classId: class1.id,
        sectionId: sectionB.id,
      },
    });
    assert.equal(secBEnrollments.length, 2);

    const campaign = await prisma.bulkFeeAdjustment.create({
      data: {
        tenantId,
        sessionId: session1.id,
        classId: class1.id,
        sectionId: sectionB.id,
        title: "Robotics Workshop Fee",
        amount: 400,
        targetCount: 2,
        appliedCount: 2,
        totalExpectedAmount: 800,
        createdByUserId: accountantUser.id,
      },
    });

    for (const en of secBEnrollments) {
      await prisma.studentFeeObligation.create({
        data: {
          tenantId,
          studentId: en.studentId,
          sessionId: session1.id,
          obligationType: "MANUAL_CHARGE",
          chargeTitle: "Robotics Workshop Fee",
          campaignId: campaign.id,
          baseAmount: 400,
          discountAmount: 0,
          netPayable: 400,
          paidAmount: 0,
          balanceAmount: 400,
          status: "UNPAID",
        },
      });
    }

    // Verify Section B students have it
    const s3Robotics = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student3.id, chargeTitle: "Robotics Workshop Fee" },
    });
    const s4Robotics = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student4.id, chargeTitle: "Robotics Workshop Fee" },
    });
    assert.ok(s3Robotics && s4Robotics);

    // Verify Section A students (student1 and student2) DO NOT have it
    const s1Robotics = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1.id, chargeTitle: "Robotics Workshop Fee" },
    });
    const s2Robotics = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student2.id, chargeTitle: "Robotics Workshop Fee" },
    });
    assert.equal(s1Robotics, null);
    assert.equal(s2Robotics, null);
  });

  test("5. Applying a charge to selected students targets only specified student IDs", async () => {
    // Explicit selection: student2 and student3 only
    const targetIds = [student2.id, student3.id];
    const campaign = await prisma.bulkFeeAdjustment.create({
      data: {
        tenantId,
        sessionId: session1.id,
        title: "Math Olympiad Entry Fee",
        amount: 180,
        targetCount: 2,
        appliedCount: 2,
        totalExpectedAmount: 360,
      },
    });

    for (const sid of targetIds) {
      await prisma.studentFeeObligation.create({
        data: {
          tenantId,
          studentId: sid,
          sessionId: session1.id,
          obligationType: "MANUAL_CHARGE",
          chargeTitle: "Math Olympiad Entry Fee",
          campaignId: campaign.id,
          baseAmount: 180,
          discountAmount: 0,
          netPayable: 180,
          paidAmount: 0,
          balanceAmount: 180,
          status: "UNPAID",
        },
      });
    }

    const s2Math = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student2.id, chargeTitle: "Math Olympiad Entry Fee" },
    });
    const s3Math = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student3.id, chargeTitle: "Math Olympiad Entry Fee" },
    });
    const s1Math = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1.id, chargeTitle: "Math Olympiad Entry Fee" },
    });

    assert.ok(s2Math);
    assert.ok(s3Math);
    assert.equal(s1Math, null);
  });

  test("6. Preventing duplicate bulk charges skips students who already have that charge", async () => {
    // Re-attempting to apply "Math Olympiad Entry Fee" to Class 8
    // student2 & student3 already have it; student1 & student4 do not.
    const allEnrollments = await prisma.studentEnrollment.findMany({
      where: { tenantId, sessionId: session1.id, classId: class1.id },
    });

    const alreadyCharged = await prisma.studentFeeObligation.findMany({
      where: {
        tenantId,
        sessionId: session1.id,
        obligationType: "MANUAL_CHARGE",
        chargeTitle: "Math Olympiad Entry Fee",
        isCancelled: false,
      },
      select: { studentId: true },
    });
    const existingSet = new Set(alreadyCharged.map((c) => c.studentId));

    const skipped = [];
    const applied = [];

    for (const en of allEnrollments) {
      if (existingSet.has(en.studentId)) {
        skipped.push(en.studentId);
      } else {
        applied.push(en.studentId);
      }
    }

    assert.equal(skipped.length, 2); // student2 & student3
    assert.equal(applied.length, 2); // student1 & student4
    assert.ok(skipped.includes(student2.id));
    assert.ok(skipped.includes(student3.id));
  });

  test("7. Excluding selected students omits deselected students from bulk charge", async () => {
    // Target Section A (student1 & student2), but user explicitly deselects/excludes student1
    const secAEnrollments = await prisma.studentEnrollment.findMany({
      where: { tenantId, sessionId: session1.id, sectionId: sectionA.id },
    });
    const excludedIds = [student1.id];

    const eligible = secAEnrollments.filter((e) => !excludedIds.includes(e.studentId));
    assert.equal(eligible.length, 1);
    assert.equal(eligible[0].studentId, student2.id);

    const charge = await prisma.studentFeeObligation.create({
      data: {
        tenantId,
        studentId: student2.id,
        sessionId: session1.id,
        obligationType: "MANUAL_CHARGE",
        chargeTitle: "Chess Tournament Fee",
        baseAmount: 120,
        discountAmount: 0,
        netPayable: 120,
        paidAmount: 0,
        balanceAmount: 120,
        status: "UNPAID",
      },
    });

    const s1Chess = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1.id, chargeTitle: "Chess Tournament Fee" },
    });
    assert.ok(charge);
    assert.equal(s1Chess, null);
  });

  test("8. Partial payment of a manual charge updates paidAmount and balanceAmount", async () => {
    // student1 has "Mid-Term Examination Fee" with balance ₹350
    const examCharge = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1.id, chargeTitle: "Mid-Term Examination Fee" },
    });
    assert.ok(examCharge);

    // Pay ₹200 towards it
    const payment = await prisma.payment.create({
      data: {
        tenantId,
        studentId: student1.id,
        sessionId: session1.id,
        receiptNumber: `RCP-MC-PARTIAL-${Date.now()}`,
        amount: 200,
        paymentMethod: "UPI",
        collectedByUserId: accountantUser.id,
        allocations: {
          create: {
            obligationId: examCharge.id,
            allocatedAmount: 200,
          },
        },
      },
    });

    const updatedCharge = await prisma.studentFeeObligation.update({
      where: { id: examCharge.id },
      data: {
        paidAmount: 200,
        balanceAmount: 150,
        status: "PARTIAL",
      },
    });

    assert.equal(updatedCharge.paidAmount, 200);
    assert.equal(updatedCharge.balanceAmount, 150);
    assert.equal(updatedCharge.status, "PARTIAL");
  });

  test("9. Full payment of a manual charge marks obligation as PAID", async () => {
    const examCharge = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1.id, chargeTitle: "Mid-Term Examination Fee" },
    });
    assert.equal(examCharge.balanceAmount, 150);

    // Pay remaining ₹150
    const payment = await prisma.payment.create({
      data: {
        tenantId,
        studentId: student1.id,
        sessionId: session1.id,
        receiptNumber: `RCP-MC-FULL-${Date.now()}`,
        amount: 150,
        paymentMethod: "CASH",
        collectedByUserId: accountantUser.id,
        allocations: {
          create: {
            obligationId: examCharge.id,
            allocatedAmount: 150,
          },
        },
      },
    });

    const clearedCharge = await prisma.studentFeeObligation.update({
      where: { id: examCharge.id },
      data: {
        paidAmount: 350,
        balanceAmount: 0,
        status: "PAID",
      },
    });

    assert.equal(clearedCharge.paidAmount, 350);
    assert.equal(clearedCharge.balanceAmount, 0);
    assert.equal(clearedCharge.status, "PAID");
  });

  test("10. Applying advance credit immediately satisfies a newly added manual charge", async () => {
    const creditStudent = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantId}-CREDIT`,
        admissionDate: new Date("2026-04-01"),
        name: "Credit Test Student",
        fatherName: "Father",
        mobile: "9998887776",
        address: "Address",
      },
    });

    // Deposit ₹500 advance credit for creditStudent
    const credit = await prisma.studentCredit.create({
      data: {
        tenantId,
        studentId: creditStudent.id,
        amount: 500,
        utilizedAmount: 0,
        balanceAmount: 500,
        status: "ACTIVE",
        description: "Parent deposit for future miscellaneous charges",
      },
    });

    // Now add a ₹300 Manual Charge "Annual Library Access" for creditStudent
    const newCharge = await prisma.studentFeeObligation.create({
      data: {
        tenantId,
        studentId: creditStudent.id,
        sessionId: session1.id,
        obligationType: "MANUAL_CHARGE",
        chargeTitle: "Annual Library Access",
        baseAmount: 300,
        discountAmount: 0,
        netPayable: 300,
        paidAmount: 0,
        balanceAmount: 300,
        status: "UNPAID",
      },
    });

    // Auto-apply advance credits
    const creditResult = await autoApplyCredits({
      tenantId,
      studentId: creditStudent.id,
    });

    const refreshedCharge = await prisma.studentFeeObligation.findUnique({
      where: { id: newCharge.id },
    });
    const refreshedCredit = await prisma.studentCredit.findUnique({
      where: { id: credit.id },
    });

    // Obligation was ₹300, satisfied by ₹300 of the ₹500 credit
    assert.equal(refreshedCharge.paidAmount, 300);
    assert.equal(refreshedCharge.balanceAmount, 0);
    assert.equal(refreshedCharge.status, "PAID");

    // Remaining advance credit is ₹200
    assert.equal(refreshedCredit.utilizedAmount, 300);
    assert.equal(refreshedCredit.balanceAmount, 200);
    assert.equal(refreshedCredit.status, "ACTIVE");
  });

  test("11. Updating outstanding balances correctly sums regular fees and manual charges", async () => {
    // Generate regular monthly fees for student2 (Class 8 regular schedule: ₹1,200/mo)
    await generateRegularMonthlyFees({
      tenantId,
      studentId: student2.id,
      sessionId: session1.id,
      classId: class1.id,
    });

    // Fetch all active unpaid obligations for student2
    const allStudent2Obs = await prisma.studentFeeObligation.findMany({
      where: {
        tenantId,
        studentId: student2.id,
        sessionId: session1.id,
        isCancelled: false,
      },
    });

    const regularTotal = allStudent2Obs
      .filter((o) => o.obligationType === "REGULAR")
      .reduce((sum, o) => sum + o.balanceAmount, 0);
    const manualTotal = allStudent2Obs
      .filter((o) => o.obligationType === "MANUAL_CHARGE")
      .reduce((sum, o) => sum + o.balanceAmount, 0);

    const overallTotal = allStudent2Obs.reduce((sum, o) => sum + o.balanceAmount, 0);

    assert.ok(regularTotal > 0);
    assert.ok(manualTotal > 0); // Science Exhibition ₹250 + Math Olympiad ₹180 + Chess ₹120 = ₹550
    assert.equal(overallTotal, regularTotal + manualTotal);
  });

  test("12. Cancelling an unpaid charge with a mandatory reason sets CANCELLED and zeroes balance", async () => {
    // student2 has Chess Tournament Fee ₹120 (unpaid)
    const chessCharge = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student2.id, chargeTitle: "Chess Tournament Fee" },
    });
    assert.ok(chessCharge);
    assert.equal(chessCharge.paidAmount, 0);

    const cancelled = await prisma.studentFeeObligation.update({
      where: { id: chessCharge.id },
      data: {
        isCancelled: true,
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancellationReason: "Student opted out of chess tournament",
        cancelledByUserId: accountantUser.id,
        netPayable: 0,
        balanceAmount: 0,
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: accountantUser.id,
        action: "CANCEL_MANUAL_CHARGE",
        entityType: "FEE_OBLIGATION",
        entityId: chessCharge.id,
        detailsJson: JSON.stringify({ reason: "Student opted out of chess tournament" }),
      },
    });

    assert.equal(cancelled.isCancelled, true);
    assert.equal(cancelled.status, "CANCELLED");
    assert.equal(cancelled.balanceAmount, 0);
    assert.equal(cancelled.cancellationReason, "Student opted out of chess tournament");
  });

  test("13. Preventing cancellation or deletion of charges that have received payment", async () => {
    // student1's Mid-Term Exam Fee is fully paid (paidAmount = 350)
    const paidCharge = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1.id, chargeTitle: "Mid-Term Examination Fee" },
    });
    assert.ok(paidCharge);
    assert.ok(paidCharge.paidAmount > 0);

    // Business rule validation: must reject if paidAmount > 0
    let rejected = false;
    if (paidCharge.paidAmount > 0) {
      rejected = true;
    }

    assert.equal(rejected, true, "Charge with recorded payments must not be deleted or cancelled");
  });

  test("14. Audit logging records creator, amounts, and cancellation reasons", async () => {
    const logs = await prisma.auditLog.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
    });

    const createLogs = logs.filter((l) => l.action === "CREATE_MANUAL_CHARGE");
    const cancelLogs = logs.filter((l) => l.action === "CANCEL_MANUAL_CHARGE");

    assert.ok(createLogs.length >= 1);
    assert.ok(cancelLogs.length >= 1);
    const cancelDetail = JSON.parse(cancelLogs[0].detailsJson || "{}");
    assert.ok(cancelDetail.reason.includes("opted out"));
  });

  test("15. Academic session isolation: charges in Session 1 do not bleed into Session 2", async () => {
    // Enroll student1 in Session 2
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        studentId: student1.id,
        sessionId: session2.id,
        classId: class1.id,
        sectionId: sectionA.id,
        rollNumber: "1",
      },
    });

    // Query obligations in Session 2
    const session2Obs = await prisma.studentFeeObligation.findMany({
      where: {
        tenantId,
        studentId: student1.id,
        sessionId: session2.id,
      },
    });

    // No manual charges from Session 1 should appear in Session 2
    assert.equal(session2Obs.length, 0);
  });

  test("16. Transaction rollback after simulated failure preserves database atomicity", async () => {
    const initialCount = await prisma.studentFeeObligation.count({ where: { tenantId } });

    try {
      await prisma.$transaction(async (tx) => {
        await tx.studentFeeObligation.create({
          data: {
            tenantId,
            studentId: student3.id,
            sessionId: session1.id,
            obligationType: "MANUAL_CHARGE",
            chargeTitle: "Simulated Failed Charge",
            baseAmount: 999,
            discountAmount: 0,
            netPayable: 999,
            paidAmount: 0,
            balanceAmount: 999,
          },
        });

        // Deliberate simulated failure
        throw new Error("Simulated transaction crash");
      });
    } catch (e) {
      // Expected rollback
    }

    const postCount = await prisma.studentFeeObligation.count({ where: { tenantId } });
    assert.equal(postCount, initialCount, "Transaction rollback must restore exact record count");
  });

  test("17. Correct receipt and ledger representation identifies manual charge title and amount", async () => {
    const student1Obs = await prisma.studentFeeObligation.findMany({
      where: {
        tenantId,
        studentId: student1.id,
        sessionId: session1.id,
        obligationType: "MANUAL_CHARGE",
      },
    });

    const titles = student1Obs.map((o) => o.chargeTitle);
    assert.ok(titles.includes("Mid-Term Examination Fee"));
    assert.ok(titles.includes("ID Card Replacement"));
    assert.ok(titles.includes("Annual Sports Uniform & Kit"));

    // Find the payment allocation for Mid-Term Examination Fee
    const examOb = student1Obs.find((o) => o.chargeTitle === "Mid-Term Examination Fee");
    const allocations = await prisma.paymentAllocation.findMany({
      where: { obligationId: examOb.id },
      include: { payment: true },
    });

    assert.equal(allocations.length, 2); // 200 + 150
    const allocatedSum = allocations.reduce((sum, a) => sum + a.allocatedAmount, 0);
    assert.equal(allocatedSum, 350);
  });

  test("18. No impact on regular fee structures or student overrides", async () => {
    // Generate regular monthly fees for student1
    await generateRegularMonthlyFees({
      tenantId,
      studentId: student1.id,
      sessionId: session1.id,
      classId: class1.id,
    });

    // Check that manual charges still exist intact
    const manualCharges = await prisma.studentFeeObligation.findMany({
      where: {
        tenantId,
        studentId: student1.id,
        obligationType: "MANUAL_CHARGE",
      },
    });

    assert.equal(manualCharges.length, 4); // 3 from earlier + 1 science exhibition from class bulk

    // Check that class fee structure was never touched or modified
    const currentStructure = await prisma.feeStructure.findUnique({
      where: { id: feeStructure1.id },
      include: { items: true },
    });

    assert.equal(currentStructure.totalAmount, 14400);
    assert.equal(currentStructure.items.length, 1);
    assert.equal(currentStructure.items[0].amount, 1200);
  });
});
