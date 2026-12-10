import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { ACADEMIC_MONTHS, getApplicableMonthsForStudent } from "../src/lib/utils.ts";

const prisma = new PrismaClient();

// Mirror of resolveStudentFeeAssessment using test prisma instance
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
      items: {
        include: { category: true },
      },
    },
  });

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

  if (structure?.items && structure.items.length > 0) {
    for (const stItem of structure.items) {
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

  if (items.length === 0 && structure && structure.totalAmount > 0) {
    const lumped = Math.round(structure.totalAmount / 12);
    classStandardMonthly = lumped;
    studentCustomizedMonthly = lumped;
  }

  const totalNetMonthly = studentCustomizedMonthly + monthlyTransportFee;

  return {
    structureId: structure?.id,
    structureName: structure?.name,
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
    select: { admissionDate: true },
  });

  if (!student) return;

  const applicableMonths = getApplicableMonthsForStudent(
    student.admissionDate || new Date(),
    new Date()
  );

  const assessment = await resolveStudentFeeAssessment({
    tenantId,
    studentId,
    sessionId,
    classId,
    tx: db,
  });

  if (!assessment.structureId) return;

  const monthlyAcademicFee = assessment.studentCustomizedMonthly;
  const oneTimeAdmissionFee = assessment.oneTimeAdmissionFee;
  const monthlyTransportFee = assessment.monthlyTransportFee;
  const itemsSnapshotJson = JSON.stringify(assessment.items);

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
    const monthOneTime = isFirstMonth ? oneTimeAdmissionFee : 0;
    const totalMonthBase = monthlyAcademicFee + monthOneTime + monthlyTransportFee;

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

describe("Development Task 02: Student-Specific Fee Structure Overrides & Customization", () => {
  const tenantCode = `OVR-TEST-${Date.now().toString().slice(-4)}`;
  let tenantId = "";
  let sessionId = "";
  let session2Id = "";
  let class1Id = "";
  let sectionAId = "";
  let tuitionCatId = "";
  let devCatId = "";
  let compCatId = "";
  let sportsCatId = "";
  let standardStructureId = "";
  let student1Id = "";
  let student2Id = "";

  test("0. Setup Test Tenant, Sessions, Class, Categories, and Standard Fee Structure", async () => {
    const passwordHash = await bcrypt.hash("Pass@1234", 10);
    const tenant = await prisma.tenant.create({
      data: {
        name: "Fee Customization Academy",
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
      },
    });

    tenantId = tenant.id;
    sessionId = tenant.sessions.find((s) => s.name === "2026-2027").id;
    session2Id = tenant.sessions.find((s) => s.name === "2027-2028").id;

    tuitionCatId = tenant.feeCategories.find((c) => c.name === "Tuition Fee").id;
    devCatId = tenant.feeCategories.find((c) => c.name === "Development Fee").id;
    compCatId = tenant.feeCategories.find((c) => c.name === "Computer Fee").id;
    sportsCatId = tenant.feeCategories.find((c) => c.name === "Sports & Activity Fee").id;

    // Create Class 1 and Section A
    const cls = await prisma.class.create({
      data: { tenantId, name: "Class 1", displayOrder: 1 },
    });
    class1Id = cls.id;

    const sec = await prisma.section.create({
      data: { tenantId, classId: class1Id, name: "A" },
    });
    sectionAId = sec.id;

    // Standard Class 1 Fee Structure:
    // Tuition: ₹1,000, Development: ₹200, Computer: ₹150 (Total Monthly = ₹1,350)
    const struct = await prisma.feeStructure.create({
      data: {
        tenantId,
        sessionId,
        classId: class1Id,
        name: "Class 1 Standard Structure 2026-27",
        totalAmount: 16200, // 1350 * 12
        items: {
          create: [
            { categoryId: tuitionCatId, amount: 1000, frequency: "MONTHLY" },
            { categoryId: devCatId, amount: 200, frequency: "MONTHLY" },
            { categoryId: compCatId, amount: 150, frequency: "MONTHLY" },
          ],
        },
      },
    });
    standardStructureId = struct.id;

    // Student 1: Test student for overrides
    const s1 = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-01`,
        name: "Dev Patel",
        fatherName: "Sanjay Patel",
        mobile: "9876543201",
        address: "Sector 14, Jaipur",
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

    // Student 2: Test student for historical & session tests
    const s2 = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-02`,
        name: "Ananya Roy",
        fatherName: "Subhash Roy",
        mobile: "9876543202",
        address: "Sector 15, Jaipur",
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
      },
    });
    student2Id = s2.id;

    assert.ok(tenantId);
    assert.ok(student1Id);
    assert.ok(student2Id);
  });

  // TEST 1: Standard class fee without overrides
  test("1. Standard class fee without overrides resolves standard amounts", async () => {
    const assessment = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    assert.equal(assessment.classStandardMonthly, 1350); // 1000 + 200 + 150
    assert.equal(assessment.studentCustomizedMonthly, 1350);
    assert.equal(assessment.items.length, 3);
    assert.equal(assessment.activeOverridesCount, 0);

    const tuition = assessment.items.find((i) => i.categoryId === tuitionCatId);
    assert.equal(tuition.assessedAmount, 1000);
    assert.equal(tuition.overrideType, "STANDARD");
    assert.equal(tuition.difference, 0);
  });

  // TEST 2: Student-specific tuition reduction
  test("2. Student-specific tuition reduction (₹1,000 -> ₹800)", async () => {
    // Create override: Tuition -> ₹800
    const ov = await prisma.studentFeeOverride.create({
      data: {
        tenantId,
        studentId: student1Id,
        sessionId,
        categoryId: tuitionCatId,
        overrideType: "CUSTOM_AMOUNT",
        amount: 800,
        frequency: "MONTHLY",
        effectiveFrom: new Date("2026-04-01"),
        reason: "Staff ward concession",
      },
    });
    assert.ok(ov.id);

    const assessment = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    assert.equal(assessment.classStandardMonthly, 1350);
    assert.equal(assessment.studentCustomizedMonthly, 1150); // 800 + 200 + 150
    assert.equal(assessment.activeOverridesCount, 1);

    const tuition = assessment.items.find((i) => i.categoryId === tuitionCatId);
    assert.equal(tuition.assessedAmount, 800);
    assert.equal(tuition.standardAmount, 1000);
    assert.equal(tuition.difference, -200);
    assert.equal(tuition.overrideType, "CUSTOM_AMOUNT");
  });

  // TEST 3: Complete exemption of one fee head
  test("3. Complete exemption of Computer Fee (₹150 -> ₹0)", async () => {
    // Create exemption override for Computer Fee
    await prisma.studentFeeOverride.create({
      data: {
        tenantId,
        studentId: student1Id,
        sessionId,
        categoryId: compCatId,
        overrideType: "EXEMPTION",
        amount: 0,
        frequency: "MONTHLY",
        effectiveFrom: new Date("2026-04-01"),
        reason: "Opted out of computer lab",
      },
    });

    const assessment = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    // Tuition: 800, Development: 200, Computer: 0 -> Total Monthly = 1000
    assert.equal(assessment.classStandardMonthly, 1350);
    assert.equal(assessment.studentCustomizedMonthly, 1000); // 800 + 200 + 0

    const comp = assessment.items.find((i) => i.categoryId === compCatId);
    assert.equal(comp.assessedAmount, 0);
    assert.equal(comp.standardAmount, 150);
    assert.equal(comp.difference, -150);
    assert.equal(comp.overrideType, "EXEMPTION");
  });

  // TEST 4: Additional recurring fee
  test("4. Additional recurring fee (Sports Fee ₹100 not in class structure)", async () => {
    // Create additional fee override
    await prisma.studentFeeOverride.create({
      data: {
        tenantId,
        studentId: student1Id,
        sessionId,
        categoryId: sportsCatId,
        overrideType: "ADDITIONAL_FEE",
        amount: 100,
        frequency: "MONTHLY",
        effectiveFrom: new Date("2026-04-01"),
        reason: "Special Cricket Academy Coaching",
      },
    });

    const assessment = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    // Tuition: 800 + Dev: 200 + Comp: 0 + Sports: 100 = 1100
    assert.equal(assessment.studentCustomizedMonthly, 1100);
    assert.equal(assessment.items.length, 4);

    const sports = assessment.items.find((i) => i.categoryId === sportsCatId);
    assert.equal(sports.assessedAmount, 100);
    assert.equal(sports.standardAmount, 0);
    assert.equal(sports.difference, 100);
    assert.equal(sports.overrideType, "ADDITIONAL_FEE");
  });

  // TEST 5: Multiple simultaneous overrides matching prompt specification
  test("5. Multiple simultaneous overrides: Tuition 800, Dev 200, Comp 0, Transport 0 = ₹1,000 expected", async () => {
    // Remove sports fee override for this specific test
    await prisma.studentFeeOverride.deleteMany({
      where: { tenantId, studentId: student1Id, categoryId: sportsCatId },
    });

    // Ensure commuteMethod is SELF (Transport = 0)
    await prisma.student.update({
      where: { id: student1Id },
      data: { commuteMethod: "SELF", transportFee: 0 },
    });

    const assessment = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    // Expected monthly: Tuition 800 + Development 200 + Computer 0 + Transport 0 = 1000
    assert.equal(assessment.studentCustomizedMonthly, 1000);
    assert.equal(assessment.monthlyTransportFee, 0);
    assert.equal(assessment.totalNetMonthly, 1000);
  });

  // TEST 6: Override expiry
  test("6. Override expiry: Expired override falls back to standard class fee", async () => {
    // Create an override that expired in the past
    await prisma.studentFeeOverride.create({
      data: {
        tenantId,
        studentId: student2Id,
        sessionId,
        categoryId: tuitionCatId,
        overrideType: "CUSTOM_AMOUNT",
        amount: 500,
        frequency: "MONTHLY",
        effectiveFrom: new Date("2026-04-01"),
        effectiveTo: new Date("2026-04-30"), // Expired after April
        reason: "April temporary discount",
      },
    });

    // When evaluating on May 15, 2026 (after expiry)
    const assessmentMay = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student2Id,
      sessionId,
      classId: class1Id,
      targetDate: new Date("2026-05-15"),
      tx: prisma,
    });

    const tuition = assessmentMay.items.find((i) => i.categoryId === tuitionCatId);
    assert.equal(tuition.assessedAmount, 1000, "Reverted to standard class amount of ₹1,000");
    assert.equal(tuition.overrideType, "STANDARD");
  });

  // TEST 7: Future-only application
  test("7. Future-only application: Override effective in the future is ignored today", async () => {
    // Create override effective next year
    await prisma.studentFeeOverride.create({
      data: {
        tenantId,
        studentId: student2Id,
        sessionId,
        categoryId: devCatId,
        overrideType: "CUSTOM_AMOUNT",
        amount: 50,
        frequency: "MONTHLY",
        effectiveFrom: new Date("2027-01-01"), // Future
        reason: "Future term waiver",
      },
    });

    // Evaluating today (2026)
    const assessmentToday = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student2Id,
      sessionId,
      classId: class1Id,
      targetDate: new Date("2026-06-01"),
      tx: prisma,
    });

    const dev = assessmentToday.items.find((i) => i.categoryId === devCatId);
    assert.equal(dev.assessedAmount, 200, "Still standard ₹200 because effective date is in the future");
    assert.equal(dev.overrideType, "STANDARD");
  });

  // TEST 8: Historical demand preservation
  test("8. Historical demand preservation: Already paid or posted demands are preserved", async () => {
    // Create an existing obligation for Student 2 with payment
    const historicalOb = await prisma.studentFeeObligation.create({
      data: {
        tenantId,
        studentId: student2Id,
        sessionId,
        structureId: standardStructureId,
        feeMonth: "April",
        baseAmount: 1350,
        paidAmount: 1350,
        balanceAmount: 0,
        netPayable: 1350,
        status: "PAID",
      },
    });

    // Now introduce an override for student 2 (Tuition 800)
    await prisma.studentFeeOverride.create({
      data: {
        tenantId,
        studentId: student2Id,
        sessionId,
        categoryId: tuitionCatId,
        overrideType: "CUSTOM_AMOUNT",
        amount: 800,
        frequency: "MONTHLY",
        effectiveFrom: new Date("2026-04-01"),
        reason: "Late override application",
      },
    });

    // Re-run monthly fee generation
    await generateStudentMonthlyFeeObligations({
      tenantId,
      studentId: student2Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    // Check historical obligation: must remain 1350 paid, NOT overwritten
    const checkedOb = await prisma.studentFeeObligation.findUnique({
      where: { id: historicalOb.id },
    });
    assert.equal(checkedOb.baseAmount, 1350, "Historical baseAmount preserved");
    assert.equal(checkedOb.netPayable, 1350);
    assert.equal(checkedOb.paidAmount, 1350);
    assert.equal(checkedOb.status, "PAID");
  });

  // TEST 9 & 10: Interaction with percentage and fixed concessions
  test("9 & 10. Concessions remain separate from base fee overrides", async () => {
    // Student 1 has base assessed monthly fee of ₹1,000 (Tuition 800, Dev 200, Comp 0)
    // Run generation
    await generateStudentMonthlyFeeObligations({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    const ob = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "April" },
    });

    assert.equal(ob.baseAmount, 1000, "Base amount reflects student override (₹1,000)");

    // Apply ₹200 concession (waiver)
    const discountedNet = ob.baseAmount - 200;
    await prisma.studentFeeObligation.update({
      where: { id: ob.id },
      data: {
        discountAmount: 200,
        concessionReason: "Merit concession",
        netPayable: discountedNet,
        balanceAmount: discountedNet,
      },
    });

    const updatedOb = await prisma.studentFeeObligation.findUnique({ where: { id: ob.id } });
    assert.equal(updatedOb.baseAmount, 1000, "Base amount unchanged");
    assert.equal(updatedOb.discountAmount, 200, "Concession recorded separately");
    assert.equal(updatedOb.netPayable, 800, "Net payable = Base (1000) - Discount (200) = 800");
  });

  // TEST 11: Interaction with transport fee customization
  test("11. Transport fee customization is added cleanly on top of customized base fee", async () => {
    // Attach School Bus transport fee of ₹500 to Student 1
    await prisma.student.update({
      where: { id: student1Id },
      data: { commuteMethod: "SCHOOL_BUS", transportFee: 500 },
    });

    const assessment = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student1Id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    // Base: 1000, Transport: 500 -> Total: 1500
    assert.equal(assessment.studentCustomizedMonthly, 1000);
    assert.equal(assessment.monthlyTransportFee, 500);
    assert.equal(assessment.totalNetMonthly, 1500);
  });

  // TEST 12: Fee generation across different academic sessions
  test("12. Fee overrides in Session 1 do not bleed into Session 2", async () => {
    // Check Session 2 assessment for Student 1 (no overrides created for Session 2)
    const assessmentS2 = await resolveStudentFeeAssessment({
      tenantId,
      studentId: student1Id,
      sessionId: session2Id,
      classId: class1Id,
      tx: prisma,
    });

    assert.equal(assessmentS2.activeOverridesCount, 0, "No overrides for Session 2");
  });

  // TEST 13: Advance credit application to customized fee demands
  test("13. Advance credit application cleanly waterfalls to customized fee demands", async () => {
    // Create student 3 with customized fee of ₹500
    const s3 = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-03`,
        name: "Rohit Sen",
        fatherName: "Father",
        mobile: "9876543203",
        address: "Address",
        admissionDate: new Date("2026-04-01"),
        status: "ACTIVE",
        enrollments: {
          create: {
            tenantId,
            sessionId,
            classId: class1Id,
            sectionId: sectionAId,
            rollNumber: "03",
            status: "ACTIVE",
          },
        },
      },
    });

    // Create an override for student 3: Tuition 500 + Exempt Dev + Exempt Comp = ₹500/mo
    await prisma.studentFeeOverride.createMany({
      data: [
        {
          tenantId,
          studentId: s3.id,
          sessionId,
          categoryId: tuitionCatId,
          overrideType: "CUSTOM_AMOUNT",
          amount: 500,
          frequency: "MONTHLY",
        },
        {
          tenantId,
          studentId: s3.id,
          sessionId,
          categoryId: devCatId,
          overrideType: "EXEMPTION",
          amount: 0,
          frequency: "MONTHLY",
        },
        {
          tenantId,
          studentId: s3.id,
          sessionId,
          categoryId: compCatId,
          overrideType: "EXEMPTION",
          amount: 0,
          frequency: "MONTHLY",
        },
      ],
    });

    // Create a ₹1,200 active advance credit for student 3
    await prisma.studentCredit.create({
      data: {
        tenantId,
        studentId: s3.id,
        amount: 1200,
        utilizedAmount: 0,
        balanceAmount: 1200,
        status: "ACTIVE",
      },
    });

    // Generate monthly fees for student 3
    await generateStudentMonthlyFeeObligations({
      tenantId,
      studentId: s3.id,
      sessionId,
      classId: class1Id,
      tx: prisma,
    });

    // Student 3 obligations are ₹500/month generated from April through present (Nov)
    // Advance credit of ₹1,200 waterfalls: April (₹500 full), May (₹500 full), June (₹200 partial, ₹300 balance remaining)
    const aprilOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: s3.id, feeMonth: "April" },
    });
    const mayOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: s3.id, feeMonth: "May" },
    });
    const juneOb = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: s3.id, feeMonth: "June" },
    });

    assert.equal(aprilOb.netPayable, 500);
    assert.equal(aprilOb.status, "PAID");
    assert.equal(aprilOb.balanceAmount, 0);

    assert.equal(mayOb.netPayable, 500);
    assert.equal(mayOb.status, "PAID");
    assert.equal(mayOb.balanceAmount, 0);

    assert.equal(juneOb.netPayable, 500);
    assert.equal(juneOb.paidAmount, 200);
    assert.equal(juneOb.balanceAmount, 300);
    assert.equal(juneOb.status, "PARTIAL");

    const creditCheck = await prisma.studentCredit.findFirst({
      where: { tenantId, studentId: s3.id },
    });
    assert.equal(creditCheck.utilizedAmount, 1200);
    assert.equal(creditCheck.balanceAmount, 0);
    assert.equal(creditCheck.status, "EXHAUSTED");
  });

  // TEST 14: No duplicate fee generation
  test("14. Re-running generation does not duplicate fee demands", async () => {
    const countBefore = await prisma.studentFeeObligation.count({
      where: { tenantId, studentId: student1Id },
    });

    // Run again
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

    assert.equal(countBefore, countAfter, "No duplicates generated");
  });

  // TEST 15: Correct outstanding balances & snapshot verification
  test("15. Obligations preserve itemsJson snapshot of customized fee components", async () => {
    const ob = await prisma.studentFeeObligation.findFirst({
      where: { tenantId, studentId: student1Id, feeMonth: "May" },
    });

    assert.ok(ob.itemsJson, "itemsJson snapshot exists");
    const parsed = JSON.parse(ob.itemsJson);
    assert.ok(Array.isArray(parsed));
    assert.ok(parsed.length >= 3);

    const tuitionSnap = parsed.find((p) => p.categoryId === tuitionCatId);
    assert.equal(tuitionSnap.assessedAmount, 800);
    assert.equal(tuitionSnap.overrideType, "CUSTOM_AMOUNT");

    const compSnap = parsed.find((p) => p.categoryId === compCatId);
    assert.equal(compSnap.assessedAmount, 0);
    assert.equal(compSnap.overrideType, "EXEMPTION");
  });

  // Cleanup
  after(async () => {
    await prisma.creditAllocation.deleteMany({ where: { credit: { tenantId } } });
    await prisma.studentCredit.deleteMany({ where: { tenantId } });
    await prisma.studentFeeOverride.deleteMany({ where: { tenantId } });
    await prisma.paymentAllocation.deleteMany({ where: { payment: { tenantId } } });
    await prisma.payment.deleteMany({ where: { tenantId } });
    await prisma.studentFeeObligation.deleteMany({ where: { tenantId } });
    await prisma.feeStructureItem.deleteMany({ where: { structure: { tenantId } } });
    await prisma.feeStructure.deleteMany({ where: { tenantId } });
    await prisma.studentEnrollment.deleteMany({ where: { tenantId } });
    await prisma.student.deleteMany({ where: { tenantId } });
    await prisma.section.deleteMany({ where: { tenantId } });
    await prisma.class.deleteMany({ where: { tenantId } });
    await prisma.feeCategory.deleteMany({ where: { tenantId } });
    await prisma.academicSession.deleteMany({ where: { tenantId } });
    await prisma.user.deleteMany({ where: { tenantId } });
    await prisma.tenant.delete({ where: { id: tenantId } });
    await prisma.$disconnect();
  });
});
