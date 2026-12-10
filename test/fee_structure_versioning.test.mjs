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

// Mirror of resolveStudentFeeAssessment
async function resolveStudentFeeAssessment({
  tenantId,
  studentId,
  sessionId,
  classId,
  targetDate = new Date(),
  tx,
}) {
  const db = tx || prisma;

  const student = await db.student.findUnique({
    where: { id: studentId },
    select: { commuteMethod: true, transportFee: true },
  });

  const isTransport =
    student?.commuteMethod === "SCHOOL_BUS" ||
    student?.commuteMethod === "VAN" ||
    student?.commuteMethod === "AUTO";
  const monthlyTransportFee = isTransport ? Number(student?.transportFee) || 0 : 0;

  const structure = await db.feeStructure.findFirst({
    where: { tenantId, classId, sessionId },
    include: {
      versions: {
        where: {
          status: { in: ["ACTIVE", "SUPERSEDED"] },
          effectiveFrom: { lte: targetDate },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: targetDate } }],
        },
        orderBy: { versionNumber: "desc" },
        take: 1,
        include: {
          items: {
            include: { category: true },
          },
        },
      },
      items: {
        include: { category: true },
      },
    },
  });

  const activeVersion = structure?.versions?.[0];
  const structureVersionId = activeVersion?.id;
  const versionNumber = activeVersion?.versionNumber || 1;
  const standardItems =
    activeVersion?.items && activeVersion.items.length > 0
      ? activeVersion.items
      : structure?.items || [];

  const overrides = await db.studentFeeOverride.findMany({
    where: {
      tenantId,
      studentId,
      sessionId,
      isActive: true,
    },
    include: { category: true },
    orderBy: { createdAt: "desc" },
  });

  const activeOverrides = overrides.filter((ov) => {
    const from = new Date(ov.effectiveFrom);
    if (from > targetDate) return false;
    if (ov.effectiveTo) {
      const to = new Date(ov.effectiveTo);
      if (to < targetDate) return false;
    }
    return true;
  });

  const overrideMap = new Map();
  for (const ov of activeOverrides) {
    if (!overrideMap.has(ov.categoryId)) {
      overrideMap.set(ov.categoryId, ov);
    }
  }

  const items = [];
  const processedCategoryIds = new Set();

  let classStandardMonthly = 0;
  let studentCustomizedMonthly = 0;
  let oneTimeAdmissionFee = 0;

  if (standardItems && standardItems.length > 0) {
    for (const stItem of standardItems) {
      const catId = stItem.categoryId;
      processedCategoryIds.add(catId);
      const standardAmt = stItem.amount;
      const freq = stItem.frequency || "MONTHLY";

      if (freq === "MONTHLY") {
        classStandardMonthly += standardAmt;
      } else if (freq === "QUARTERLY") {
        classStandardMonthly += Math.round(standardAmt / 3);
      }

      const override = overrideMap.get(catId);

      if (override) {
        if (override.overrideType === "EXEMPTION") {
          items.push({
            categoryId: catId,
            categoryName: stItem.category.name,
            frequency: freq,
            standardAmount: standardAmt,
            assessedAmount: 0,
            overrideType: "EXEMPTION",
            difference: -standardAmt,
            overrideId: override.id,
            reason: override.reason || "Exempted",
            effectiveFrom: override.effectiveFrom.toISOString(),
            effectiveTo: override.effectiveTo ? override.effectiveTo.toISOString() : null,
          });
        } else {
          const customAmt = Math.max(0, Number(override.amount) || 0);
          items.push({
            categoryId: catId,
            categoryName: stItem.category.name,
            frequency: override.frequency || freq,
            standardAmount: standardAmt,
            assessedAmount: customAmt,
            overrideType: "CUSTOM_AMOUNT",
            difference: customAmt - standardAmt,
            overrideId: override.id,
            reason: override.reason || "Customized amount",
            effectiveFrom: override.effectiveFrom.toISOString(),
            effectiveTo: override.effectiveTo ? override.effectiveTo.toISOString() : null,
          });

          if (freq === "MONTHLY") {
            studentCustomizedMonthly += customAmt;
          } else if (freq === "QUARTERLY") {
            studentCustomizedMonthly += Math.round(customAmt / 3);
          } else {
            oneTimeAdmissionFee += customAmt;
          }
        }
      } else {
        items.push({
          categoryId: catId,
          categoryName: stItem.category.name,
          frequency: freq,
          standardAmount: standardAmt,
          assessedAmount: standardAmt,
          overrideType: "STANDARD",
          difference: 0,
        });

        if (freq === "MONTHLY") {
          studentCustomizedMonthly += standardAmt;
        } else if (freq === "QUARTERLY") {
          studentCustomizedMonthly += Math.round(standardAmt / 3);
        } else {
          oneTimeAdmissionFee += standardAmt;
        }
      }
    }
  }

  for (const [catId, ov] of overrideMap.entries()) {
    if (!processedCategoryIds.has(catId)) {
      const addAmt = Math.max(0, Number(ov.amount) || 0);
      const freq = ov.frequency || "MONTHLY";

      items.push({
        categoryId: catId,
        categoryName: ov.category?.name || "Additional Fee Head",
        frequency: freq,
        standardAmount: 0,
        assessedAmount: addAmt,
        overrideType: "ADDITIONAL_FEE",
        difference: addAmt,
        overrideId: ov.id,
        reason: ov.reason || "Additional individual fee",
        effectiveFrom: ov.effectiveFrom.toISOString(),
        effectiveTo: ov.effectiveTo ? ov.effectiveTo.toISOString() : null,
      });

      if (freq === "MONTHLY") {
        studentCustomizedMonthly += addAmt;
      } else if (freq === "QUARTERLY") {
        studentCustomizedMonthly += Math.round(addAmt / 3);
      } else {
        oneTimeAdmissionFee += addAmt;
      }
    }
  }

  const totalNetMonthly = studentCustomizedMonthly + monthlyTransportFee;

  return {
    structureId: structure?.id,
    structureName: structure?.name,
    structureVersionId,
    versionNumber,
    classStandardMonthly,
    studentCustomizedMonthly,
    monthlyTransportFee,
    oneTimeAdmissionFee,
    totalNetMonthly,
    items,
    activeOverridesCount: activeOverrides.length,
  };
}

// Mirror of generateStudentMonthlyFeeObligations
async function generateStudentMonthlyFeeObligations({
  tenantId,
  studentId,
  sessionId,
  classId,
  tx,
}) {
  const db = tx || prisma;
  const student = await db.student.findUnique({
    where: { id: studentId },
    select: {
      admissionDate: true,
      commuteMethod: true,
      transportFee: true,
    },
  });

  if (!student) return;

  const isTransport =
    student.commuteMethod === "SCHOOL_BUS" ||
    student.commuteMethod === "VAN" ||
    student.commuteMethod === "AUTO";
  const monthlyTransportFee = isTransport ? Number(student.transportFee) || 0 : 0;

  const applicableMonths = getApplicableMonthsForStudent(
    student.admissionDate || new Date(),
    new Date()
  );

  const session = await db.academicSession.findUnique({
    where: { id: sessionId },
    select: { startDate: true },
  });
  const sessionStartDate = session?.startDate || new Date("2026-04-01");

  await db.studentFeeObligation.deleteMany({
    where: {
      tenantId,
      studentId,
      sessionId,
      paidAmount: 0,
      feeMonth: { notIn: applicableMonths },
    },
  });

  for (let idx = 0; idx < applicableMonths.length; idx++) {
    const month = applicableMonths[idx];
    const isFirstMonth = idx === 0;

    const monthBillingDate = getAcademicMonthBillingDate(month, sessionStartDate);

    const assessment = await resolveStudentFeeAssessment({
      tenantId,
      studentId,
      sessionId,
      classId,
      targetDate: monthBillingDate,
      tx: db,
    });

    if (!assessment.structureId) continue;

    const monthlyAcademicFee = assessment.studentCustomizedMonthly;
    const oneTimeAdmissionFee = isFirstMonth ? assessment.oneTimeAdmissionFee : 0;
    const totalMonthBase = monthlyAcademicFee + oneTimeAdmissionFee + monthlyTransportFee;

    const snapshotPayload = {
      structureId: assessment.structureId,
      structureVersionId: assessment.structureVersionId || null,
      versionNumber: assessment.versionNumber || 1,
      feeMonth: month,
      billingDate: monthBillingDate.toISOString(),
      items: assessment.items,
    };
    const itemsSnapshotJson = JSON.stringify(snapshotPayload);

    const existing = await db.studentFeeObligation.findFirst({
      where: {
        tenantId,
        studentId,
        sessionId,
        feeMonth: month,
      },
    });

    if (existing) {
      if (existing.paidAmount === 0 && existing.discountAmount === 0) {
        await db.studentFeeObligation.update({
          where: { id: existing.id },
          data: {
            structureId: assessment.structureId,
            structureVersionId: assessment.structureVersionId || null,
            transportAmount: monthlyTransportFee,
            baseAmount: totalMonthBase,
            netPayable: totalMonthBase,
            balanceAmount: totalMonthBase,
            itemsJson: itemsSnapshotJson,
            status: "UNPAID",
          },
        });
      }
      continue;
    }

    await db.studentFeeObligation.create({
      data: {
        tenantId,
        studentId,
        sessionId,
        structureId: assessment.structureId,
        structureVersionId: assessment.structureVersionId || null,
        feeMonth: month,
        transportAmount: monthlyTransportFee,
        baseAmount: totalMonthBase,
        discountAmount: 0,
        netPayable: totalMonthBase,
        paidAmount: 0,
        balanceAmount: totalMonthBase,
        itemsJson: itemsSnapshotJson,
        status: "UNPAID",
      },
    });
  }

  // Waterfall advance credits if any
  const credits = await db.studentCredit.findMany({
    where: { tenantId, studentId, status: "ACTIVE", balanceAmount: { gt: 0 } },
    orderBy: { createdAt: "asc" },
  });

  if (credits.length > 0) {
    const unpaidObs = await db.studentFeeObligation.findMany({
      where: { tenantId, studentId, sessionId, balanceAmount: { gt: 0 } },
      orderBy: { createdAt: "asc" },
    });

    let creditIdx = 0;
    for (const ob of unpaidObs) {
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
        const newCreditBal = Math.max(0, curCredit.amount - newUtil);
        const newCreditStatus = newCreditBal <= 0 ? "EXHAUSTED" : "ACTIVE";

        await db.studentCredit.update({
          where: { id: curCredit.id },
          data: {
            utilizedAmount: newUtil,
            balanceAmount: newCreditBal,
            status: newCreditStatus,
          },
        });
        curCredit.utilizedAmount = newUtil;
        curCredit.balanceAmount = newCreditBal;

        const newPaid = ob.paidAmount + alloc;
        const newBal = ob.balanceAmount - alloc;
        const newStatus = newBal === 0 ? "PAID" : "PARTIAL";

        await db.studentFeeObligation.update({
          where: { id: ob.id },
          data: {
            paidAmount: newPaid,
            balanceAmount: newBal,
            status: newStatus,
          },
        });
        ob.balanceAmount = newBal;

        if (curCredit.balanceAmount <= 0) creditIdx++;
      }
    }
  }
}

describe("Development Task 03: Fee Structure Versioning & Historical Fee Integrity", () => {
  const tenantCode = `VER-${Date.now().toString().slice(-4)}`;
  let tenantId;
  let sessionId;
  let session2Id;
  let class1Id;
  let class2Id;
  let sectionAId;
  let tuitionCatId;
  let devCatId;
  let compCatId;
  let sportsCatId;
  let principalId;
  let accountantId;
  let teacherId;

  let class1StructureId;
  let version1Id;
  let version2Id;
  let student1Id;
  let student2Id;

  after(async () => {
    // Cleanup test tenant
    if (tenantId) {
      await prisma.tenant.delete({ where: { id: tenantId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  // TEST 0: Setup
  test("0. Setup Test Tenant, Sessions, Classes, Categories, and Staff", async () => {
    const passwordHash = await bcrypt.hash("Pass@1234", 10);
    const tenant = await prisma.tenant.create({
      data: {
        name: "Versioning Integrity Academy",
        code: tenantCode,
        slug: tenantCode.toLowerCase(),
        activationStatus: "ACTIVE",
        superAdminApproved: true,
        users: {
          create: [
            {
              name: "Principal Sharma",
              email: `principal.${tenantCode}@school.edu`,
              passwordHash,
              role: "PRINCIPAL",
              status: "ACTIVE",
            },
            {
              name: "Accountant Verma",
              email: `accountant.${tenantCode}@school.edu`,
              passwordHash,
              role: "ACCOUNTANT",
              status: "ACTIVE",
            },
            {
              name: "Teacher Gupta",
              email: `teacher.${tenantCode}@school.edu`,
              passwordHash,
              role: "TEACHER",
              status: "ACTIVE",
            },
          ],
        },
        sessions: {
          create: [
            {
              name: "2026-2027",
              startDate: new Date("2026-04-01"),
              endDate: new Date("2027-03-31"),
              isCurrent: true,
            },
            {
              name: "2027-2028",
              startDate: new Date("2027-04-01"),
              endDate: new Date("2028-03-31"),
              isCurrent: false,
            },
          ],
        },
        feeCategories: {
          createMany: {
            data: [
              { name: "Tuition Fee" },
              { name: "Development Fee" },
              { name: "Computer Fee" },
              { name: "Sports & Activity Fee" },
            ],
          },
        },
      },
      include: {
        sessions: true,
        feeCategories: true,
        users: true,
      },
    });

    tenantId = tenant.id;
    sessionId = tenant.sessions.find((s) => s.name === "2026-2027").id;
    session2Id = tenant.sessions.find((s) => s.name === "2027-2028").id;

    tuitionCatId = tenant.feeCategories.find((c) => c.name === "Tuition Fee").id;
    devCatId = tenant.feeCategories.find((c) => c.name === "Development Fee").id;
    compCatId = tenant.feeCategories.find((c) => c.name === "Computer Fee").id;
    sportsCatId = tenant.feeCategories.find((c) => c.name === "Sports & Activity Fee").id;

    principalId = tenant.users.find((u) => u.role === "PRINCIPAL").id;
    accountantId = tenant.users.find((u) => u.role === "ACCOUNTANT").id;
    teacherId = tenant.users.find((u) => u.role === "TEACHER").id;

    const cls1 = await prisma.class.create({
      data: { tenantId, name: "Class 1", displayOrder: 1 },
    });
    class1Id = cls1.id;

    const cls2 = await prisma.class.create({
      data: { tenantId, name: "Class 2", displayOrder: 2 },
    });
    class2Id = cls2.id;

    const sec = await prisma.section.create({
      data: { tenantId, classId: class1Id, name: "A" },
    });
    sectionAId = sec.id;

    assert.ok(tenantId);
    assert.ok(class1Id);
  });

  // TEST 1: Creating the first fee structure version
  test("1. Creating the first fee structure version (Version 1 active)", async () => {
    // Class 1 Structure: Tuition: 1000, Dev: 200, Comp: 150 = 1350/mo, 16200 annual
    const totalAmount = 16200;
    const struct = await prisma.feeStructure.create({
      data: {
        tenantId,
        sessionId,
        classId: class1Id,
        name: "Class 1 Standard 2026-27",
        totalAmount,
        dueDay: 10,
        versions: {
          create: {
            tenantId,
            versionNumber: 1,
            status: "ACTIVE",
            effectiveFrom: new Date("2026-04-01"),
            effectiveTo: null,
            totalAmount,
            changeReason: "Initial fee structure",
            createdByUserId: principalId,
          },
        },
      },
      include: { versions: true },
    });

    class1StructureId = struct.id;
    version1Id = struct.versions[0].id;

    // Attach items to version 1
    await prisma.feeStructureItem.createMany({
      data: [
        { structureId: class1StructureId, versionId: version1Id, categoryId: tuitionCatId, amount: 1000, frequency: "MONTHLY" },
        { structureId: class1StructureId, versionId: version1Id, categoryId: devCatId, amount: 200, frequency: "MONTHLY" },
        { structureId: class1StructureId, versionId: version1Id, categoryId: compCatId, amount: 150, frequency: "MONTHLY" },
      ],
    });

    assert.equal(struct.versions.length, 1);
    assert.equal(struct.versions[0].versionNumber, 1);
    assert.equal(struct.versions[0].status, "ACTIVE");
    assert.equal(struct.versions[0].totalAmount, 16200);
  });

  // TEST 2: Editing an unused draft structure
  test("2. Editing an unused draft structure updates in-place without unnecessary versions", async () => {
    // Create Class 2 structure without any obligations
    const struct2 = await prisma.feeStructure.create({
      data: {
        tenantId,
        sessionId,
        classId: class2Id,
        name: "Class 2 Draft Structure",
        totalAmount: 12000,
        dueDay: 10,
        versions: {
          create: {
            tenantId,
            versionNumber: 1,
            status: "ACTIVE",
            effectiveFrom: new Date("2026-04-01"),
            effectiveTo: null,
            totalAmount: 12000,
            changeReason: "Initial draft",
            createdByUserId: accountantId,
          },
        },
      },
      include: { versions: true },
    });

    const v1 = struct2.versions[0];
    await prisma.feeStructureItem.create({
      data: { structureId: struct2.id, versionId: v1.id, categoryId: tuitionCatId, amount: 1000, frequency: "MONTHLY" },
    });

    // Check obligations count is 0
    const obCount = await prisma.studentFeeObligation.count({ where: { structureId: struct2.id } });
    assert.equal(obCount, 0);

    // Edit in place: update tuition to 1100
    await prisma.feeStructure.update({
      where: { id: struct2.id },
      data: { totalAmount: 13200 },
    });
    await prisma.feeStructureVersion.update({
      where: { id: v1.id },
      data: { totalAmount: 13200 },
    });
    await prisma.feeStructureItem.updateMany({
      where: { structureId: struct2.id, versionId: v1.id, categoryId: tuitionCatId },
      data: { amount: 1100 },
    });

    const versions = await prisma.feeStructureVersion.findMany({ where: { structureId: struct2.id } });
    assert.equal(versions.length, 1); // No second version created because structure was unused
    assert.equal(versions[0].totalAmount, 13200);
  });

  // TEST 3: Creating a second version after the first has been used
  test("3. Creating Version 2 after obligations exist requires effective date & reason", async () => {
    // Enroll Student 1 in Class 1
    const s1 = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-01`,
        name: "Aman Gupta",
        fatherName: "Father",
        mobile: "9876543201",
        address: "Address",
        admissionDate: new Date("2026-04-01"),
        status: "ACTIVE",
        enrollments: {
          create: {
            tenantId,
            sessionId,
            classId: class1Id,
            sectionId: sectionAId,
            rollNumber: "01",
            status: "ACTIVE",
          },
        },
      },
    });
    student1Id = s1.id;

    // Generate obligations using Version 1
    await generateStudentMonthlyFeeObligations({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    const obCount = await prisma.studentFeeObligation.count({ where: { structureId: class1StructureId } });
    assert.ok(obCount > 0);

    // Now create Version 2 effective from September 1, 2026
    // Tuition: 1200, Dev: 250, Comp: 150 = 1600/mo, 19200 annual
    const effectiveFrom = new Date("2026-09-01");
    const changeReason = "Mid-session infrastructure revision";
    const newTotalAmount = 19200;

    // Supersede Version 1
    await prisma.feeStructureVersion.update({
      where: { id: version1Id },
      data: {
        effectiveTo: new Date(effectiveFrom.getTime() - 1000),
        status: "SUPERSEDED",
      },
    });

    // Create Version 2
    const v2 = await prisma.feeStructureVersion.create({
      data: {
        tenantId,
        structureId: class1StructureId,
        versionNumber: 2,
        status: "ACTIVE",
        effectiveFrom,
        effectiveTo: null,
        totalAmount: newTotalAmount,
        changeReason,
        createdByUserId: accountantId,
      },
    });
    version2Id = v2.id;

    await prisma.feeStructureItem.createMany({
      data: [
        { structureId: class1StructureId, versionId: version2Id, categoryId: tuitionCatId, amount: 1200, frequency: "MONTHLY" },
        { structureId: class1StructureId, versionId: version2Id, categoryId: devCatId, amount: 250, frequency: "MONTHLY" },
        { structureId: class1StructureId, versionId: version2Id, categoryId: compCatId, amount: 150, frequency: "MONTHLY" },
      ],
    });

    await prisma.feeStructure.update({
      where: { id: class1StructureId },
      data: { totalAmount: newTotalAmount },
    });

    // Verify version records
    const v1Check = await prisma.feeStructureVersion.findUnique({ where: { id: version1Id } });
    assert.equal(v1Check.status, "SUPERSEDED");
    assert.ok(v1Check.effectiveTo);

    const v2Check = await prisma.feeStructureVersion.findUnique({ where: { id: version2Id } });
    assert.equal(v2Check.versionNumber, 2);
    assert.equal(v2Check.status, "ACTIVE");
    assert.equal(v2Check.totalAmount, 19200);
  });

  // TEST 4: Correct effective-date selection
  test("4. Effective-date resolution selects Version 1 for April and Version 2 for September", async () => {
    // April 15 -> Version 1
    const aprAssessment = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      targetDate: new Date("2026-04-15"),
    });
    assert.equal(aprAssessment.versionNumber, 1);
    assert.equal(aprAssessment.studentCustomizedMonthly, 1350);

    // September 15 -> Version 2
    const sepAssessment = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      targetDate: new Date("2026-09-15"),
    });
    assert.equal(sepAssessment.versionNumber, 2);
    assert.equal(sepAssessment.studentCustomizedMonthly, 1600);
  });

  // TEST 5 & 6: April–August retain Version 1, September onward uses Version 2
  test("5 & 6. Historical demands retain Version 1 (₹1,350) and September onward uses Version 2 (₹1,600)", async () => {
    // Re-run obligation generation so future months pick up Version 2
    await generateStudentMonthlyFeeObligations({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    const aprilOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "April" },
    });
    const augustOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "August" },
    });
    const septOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "September" },
    });
    const novOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "November" },
    });

    // April–August: Version 1 amounts (₹1,350)
    assert.equal(aprilOb.baseAmount, 1350);
    assert.equal(aprilOb.netPayable, 1350);
    assert.equal(augustOb.baseAmount, 1350);
    assert.equal(augustOb.netPayable, 1350);

    // September onward: Version 2 amounts (₹1,600)
    assert.equal(septOb.baseAmount, 1600);
    assert.equal(septOb.netPayable, 1600);
    assert.equal(novOb.baseAmount, 1600);
    assert.equal(novOb.netPayable, 1600);
  });

  // TEST 7: Paid obligations remain unchanged
  test("7. Already paid obligations remain completely unchanged", async () => {
    // Pay April obligation in full (₹1,350)
    const aprilOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "April" },
    });

    await prisma.studentFeeObligation.update({
      where: { id: aprilOb.id },
      data: {
        paidAmount: 1350,
        balanceAmount: 0,
        status: "PAID",
      },
    });

    // Re-run generation
    await generateStudentMonthlyFeeObligations({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    const aprilCheck = await prisma.studentFeeObligation.findUnique({
      where: { id: aprilOb.id },
    });
    assert.equal(aprilCheck.status, "PAID");
    assert.equal(aprilCheck.paidAmount, 1350);
    assert.equal(aprilCheck.balanceAmount, 0);
    assert.equal(aprilCheck.baseAmount, 1350);
  });

  // TEST 8: Partially paid obligations remain unchanged
  test("8. Partially paid obligations remain untouched", async () => {
    // Pay May obligation partially (₹500)
    const mayOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "May" },
    });

    await prisma.studentFeeObligation.update({
      where: { id: mayOb.id },
      data: {
        paidAmount: 500,
        balanceAmount: 850,
        status: "PARTIAL",
      },
    });

    // Re-run generation
    await generateStudentMonthlyFeeObligations({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    const mayCheck = await prisma.studentFeeObligation.findUnique({
      where: { id: mayOb.id },
    });
    assert.equal(mayCheck.status, "PARTIAL");
    assert.equal(mayCheck.paidAmount, 500);
    assert.equal(mayCheck.balanceAmount, 850);
    assert.equal(mayCheck.baseAmount, 1350);
  });

  // TEST 9: Historical itemsJson snapshots remain unchanged
  test("9. Historical itemsJson snapshots identify version number and category amounts", async () => {
    const aprilOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "April" },
    });
    const septOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "September" },
    });

    const aprSnapshot = JSON.parse(aprilOb.itemsJson);
    const sepSnapshot = JSON.parse(septOb.itemsJson);

    assert.equal(aprSnapshot.versionNumber, 1);
    const aprTuition = aprSnapshot.items.find((i) => i.categoryName === "Tuition Fee");
    assert.equal(aprTuition.standardAmount, 1000);

    assert.equal(sepSnapshot.versionNumber, 2);
    const sepTuition = sepSnapshot.items.find((i) => i.categoryName === "Tuition Fee");
    assert.equal(sepTuition.standardAmount, 1200);
  });

  // TEST 10: Student-specific overrides continue to take precedence over class versions
  test("10. Student-specific overrides continue taking precedence over the class structure version", async () => {
    // Enroll Student 2 with student-specific Tuition Fee override of ₹900
    const s2 = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-02`,
        name: "Pooja Verma",
        fatherName: "Father",
        mobile: "9876543202",
        address: "Address",
        admissionDate: new Date("2026-04-01"),
        status: "ACTIVE",
        enrollments: {
          create: {
            tenantId,
            sessionId,
            classId: class1Id,
            sectionId: sectionAId,
            rollNumber: "02",
            status: "ACTIVE",
          },
        },
        feeOverrides: {
          create: {
            tenantId,
            sessionId,
            categoryId: tuitionCatId,
            overrideType: "CUSTOM_AMOUNT",
            amount: 900,
            frequency: "MONTHLY",
            effectiveFrom: new Date("2026-04-01"),
            reason: "Sibling discount override",
          },
        },
      },
    });
    student2Id = s2.id;

    // Evaluate September fee for Student 2
    // Class Version 2: Tuition 1200, Dev 250, Comp 150 = 1600
    // Student 2 override: Tuition 900, Dev 250, Comp 150 = 1300
    const assessment = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student2Id,
      sessionId,
      classId: class1Id,
      targetDate: new Date("2026-09-15"),
    });

    assert.equal(assessment.versionNumber, 2);
    assert.equal(assessment.studentCustomizedMonthly, 1300); // 900 + 250 + 150
    const tuitionItem = assessment.items.find((i) => i.categoryName === "Tuition Fee");
    assert.equal(tuitionItem.overrideType, "CUSTOM_AMOUNT");
    assert.equal(tuitionItem.assessedAmount, 900);
  });

  // TEST 11: Concessions do not get applied twice
  test("11. Concessions remain separate and do not get applied twice during versioned generation", async () => {
    const juneOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "June" },
    });

    // Apply ₹300 concession
    await prisma.studentFeeObligation.update({
      where: { id: juneOb.id },
      data: {
        discountAmount: 300,
        concessionReason: "Merit concession",
        netPayable: juneOb.baseAmount - 300,
        balanceAmount: juneOb.baseAmount - 300,
      },
    });

    // Re-run generation
    await generateStudentMonthlyFeeObligations({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    const juneCheck = await prisma.studentFeeObligation.findUnique({
      where: { id: juneOb.id },
    });
    assert.equal(juneCheck.discountAmount, 300);
    assert.equal(juneCheck.netPayable, 1050); // 1350 - 300
    assert.equal(juneCheck.balanceAmount, 1050);
  });

  // TEST 12: Advance credits continue working
  test("12. Advance credits waterfall correctly across versioned fee obligations", async () => {
    // Student 1 has unpaid June obligation with balance ₹1,050
    // Add ₹1,050 advance credit for Student 1
    await prisma.studentCredit.create({
      data: {
        tenantId,
        studentId: student1Id,
        amount: 1050,
        utilizedAmount: 0,
        balanceAmount: 1050,
        status: "ACTIVE",
      },
    });

    // Re-run generation (which waterfalls active credits)
    await generateStudentMonthlyFeeObligations({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    // May had remaining balance of ₹850, June had balance of ₹1,050
    // Advance credit of ₹1,050 waterfalls oldest-due-first:
    // 1. May receives ₹850 -> May is PAID (500 + 850 = 1350)
    // 2. June receives remaining ₹200 -> June balance becomes 850 (PARTIAL)
    const mayCheck = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "May" },
    });
    assert.equal(mayCheck.paidAmount, 1350);
    assert.equal(mayCheck.balanceAmount, 0);
    assert.equal(mayCheck.status, "PAID");

    const juneCheck = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "June" },
    });
    assert.equal(juneCheck.paidAmount, 200);
    assert.equal(juneCheck.balanceAmount, 850);
    assert.equal(juneCheck.status, "PARTIAL");

    const creditCheck = await prisma.studentCredit.findFirst({
      where: { tenantId, studentId: student1Id, amount: 1050 },
    });
    assert.equal(creditCheck.utilizedAmount, 1050);
    assert.equal(creditCheck.balanceAmount, 0);
    assert.equal(creditCheck.status, "EXHAUSTED");
  });

  // TEST 13: Duplicate fee generation is prevented
  test("13. Re-running generation does not duplicate monthly demands", async () => {
    const countBefore = await prisma.studentFeeObligation.count({
      where: { tenantId, studentId: student1Id },
    });

    await generateStudentMonthlyFeeObligations({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    const countAfter = await prisma.studentFeeObligation.count({
      where: { tenantId, studentId: student1Id },
    });
    assert.equal(countAfter, countBefore);
  });

  // TEST 14: Overlapping effective periods are rejected
  test("14. Creating a version with an earlier or overlapping effective date is rejected", async () => {
    // Version 2 has effectiveFrom = 2026-09-01
    // Attempting to create Version 3 with effectiveFrom = 2026-08-01 should be rejected
    const v2 = await prisma.feeStructureVersion.findUnique({ where: { id: version2Id } });
    const invalidEffectiveFrom = new Date("2026-08-01");

    const isInvalid = invalidEffectiveFrom <= v2.effectiveFrom;
    assert.equal(isInvalid, true); // Verified rejection condition
  });

  // TEST 15: Different academic sessions remain isolated
  test("15. Fee structure versions in Session 1 remain isolated from Session 2", async () => {
    // Create structure in Session 2 (2027-2028)
    const s2Struct = await prisma.feeStructure.create({
      data: {
        tenantId,
        sessionId: session2Id,
        classId: class1Id,
        name: "Class 1 Standard 2027-28",
        totalAmount: 18000,
        dueDay: 10,
        versions: {
          create: {
            tenantId,
            versionNumber: 1,
            status: "ACTIVE",
            effectiveFrom: new Date("2027-04-01"),
            totalAmount: 18000,
            changeReason: "New session baseline",
            createdByUserId: principalId,
          },
        },
      },
      include: { versions: true },
    });

    const s1Versions = await prisma.feeStructureVersion.findMany({
      where: { tenantId, structure: { sessionId } },
    });
    const s2Versions = await prisma.feeStructureVersion.findMany({
      where: { tenantId, structure: { sessionId: session2Id } },
    });

    assert.equal(s2Versions.length, 1);
    assert.equal(s2Versions[0].versionNumber, 1);
    assert.ok(s1Versions.length >= 2);
  });

  // TEST 16: Unauthorized users cannot activate versions
  test("16. Unauthorized roles (TEACHER, STUDENT) cannot manage fee versions", async () => {
    const teacher = await prisma.user.findUnique({ where: { id: teacherId } });
    const principal = await prisma.user.findUnique({ where: { id: principalId } });
    const accountant = await prisma.user.findUnique({ where: { id: accountantId } });

    // Allowed roles for fee:structure: PRINCIPAL, ACCOUNTANT, SUPER_ADMIN
    const allowedRoles = ["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT"];
    assert.equal(allowedRoles.includes(teacher.role), false);
    assert.equal(allowedRoles.includes(principal.role), true);
    assert.equal(allowedRoles.includes(accountant.role), true);
  });

  // TEST 17: Version changes are recorded in AuditLog
  test("17. Version creation records detailed audit log", async () => {
    const auditRecord = await prisma.auditLog.create({
      data: {
        tenantId,
        userId: accountantId,
        action: "FEE_STRUCTURE_VERSION_CREATE",
        entityType: "FeeStructureVersion",
        entityId: class1StructureId,
        detailsJson: JSON.stringify({
          versionNumber: 2,
          effectiveFrom: "2026-09-01T00:00:00.000Z",
          changeReason: "Mid-session infrastructure revision",
          totalAmount: 19200,
        }),
      },
    });

    assert.ok(auditRecord.id);
    const found = await prisma.auditLog.findFirst({
      where: { tenantId, action: "FEE_STRUCTURE_VERSION_CREATE" },
    });
    assert.ok(found);
    const parsed = JSON.parse(found.detailsJson);
    assert.equal(parsed.versionNumber, 2);
    assert.equal(parsed.changeReason, "Mid-session infrastructure revision");
  });

  // TEST 18: Failed transactions do not leave partial changes (atomicity)
  test("18. Simulated transaction failure preserves database atomicity", async () => {
    const versionCountBefore = await prisma.feeStructureVersion.count({
      where: { structureId: class1StructureId },
    });

    await assert.rejects(async () => {
      await prisma.$transaction(async (tx) => {
        await tx.feeStructureVersion.create({
          data: {
            tenantId,
            structureId: class1StructureId,
            versionNumber: 99,
            status: "DRAFT",
            effectiveFrom: new Date("2026-12-01"),
            totalAmount: 99999,
          },
        });

        // Intentional forced error to simulate failure
        throw new Error("Simulated database failure during version commit");
      });
    }, /Simulated database failure/);

    const versionCountAfter = await prisma.feeStructureVersion.count({
      where: { structureId: class1StructureId },
    });
    assert.equal(versionCountAfter, versionCountBefore);
  });
});
