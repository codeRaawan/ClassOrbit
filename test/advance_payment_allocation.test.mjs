import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { ACADEMIC_MONTHS } from "../src/lib/utils.ts";

const prisma = new PrismaClient();

async function getStudentCreditSummary(tenantId, studentId, tx) {
  const db = tx || prisma;
  const credits = await db.studentCredit.findMany({
    where: { tenantId, studentId },
    include: { allocations: true },
    orderBy: { createdAt: "asc" },
  });

  const totalCredit = credits.reduce((sum, c) => sum + (c.amount || 0), 0);
  const totalUtilized = credits.reduce((sum, c) => sum + (c.utilizedAmount || 0), 0);
  const availableCredit = credits
    .filter((c) => c.status === "ACTIVE")
    .reduce((sum, c) => sum + (c.balanceAmount || 0), 0);

  return {
    totalCredit,
    totalUtilized,
    availableCredit: Math.max(0, availableCredit),
    credits,
  };
}

async function autoApplyStudentCredits({
  tenantId,
  studentId,
  sessionId,
  maxAmountToApply,
  tx,
}) {
  const db = tx || prisma;
  let remainingCap =
    typeof maxAmountToApply === "number" && maxAmountToApply >= 0
      ? maxAmountToApply
      : Infinity;

  if (remainingCap <= 0) return { appliedTotal: 0, appliedAllocations: [] };

  const activeCredits = await db.studentCredit.findMany({
    where: {
      tenantId,
      studentId,
      status: "ACTIVE",
      balanceAmount: { gt: 0 },
    },
    orderBy: { createdAt: "asc" },
  });

  if (activeCredits.length === 0) return { appliedTotal: 0, appliedAllocations: [] };

  const obligations = await db.studentFeeObligation.findMany({
    where: {
      tenantId,
      studentId,
      ...(sessionId ? { sessionId } : {}),
      status: { in: ["UNPAID", "PARTIAL"] },
      balanceAmount: { gt: 0 },
    },
  });

  if (obligations.length === 0) return { appliedTotal: 0, appliedAllocations: [] };

  obligations.sort((a, b) => {
    const idxA = a.feeMonth ? ACADEMIC_MONTHS.indexOf(a.feeMonth) : 999;
    const idxB = b.feeMonth ? ACADEMIC_MONTHS.indexOf(b.feeMonth) : 999;
    return idxA - idxB;
  });

  let creditIdx = 0;
  let appliedTotal = 0;
  const appliedAllocations = [];

  for (const ob of obligations) {
    if (ob.balanceAmount <= 0 || remainingCap <= 0) continue;

    while (ob.balanceAmount > 0 && creditIdx < activeCredits.length && remainingCap > 0) {
      const curCredit = activeCredits[creditIdx];
      if (curCredit.balanceAmount <= 0) {
        creditIdx++;
        continue;
      }

      const allocAmount = Math.min(ob.balanceAmount, curCredit.balanceAmount, remainingCap);
      if (allocAmount <= 0) break;

      const credAlloc = await db.creditAllocation.create({
        data: {
          creditId: curCredit.id,
          obligationId: ob.id,
          allocatedAmount: allocAmount,
        },
      });

      const newUtilized = curCredit.utilizedAmount + allocAmount;
      const newCreditBal = Math.max(0, curCredit.amount - newUtilized);
      const newCreditStatus = newCreditBal <= 0 ? "EXHAUSTED" : "ACTIVE";

      await db.studentCredit.update({
        where: { id: curCredit.id },
        data: {
          utilizedAmount: newUtilized,
          balanceAmount: newCreditBal,
          status: newCreditStatus,
        },
      });

      curCredit.utilizedAmount = newUtilized;
      curCredit.balanceAmount = newCreditBal;
      curCredit.status = newCreditStatus;

      const newPaid = ob.paidAmount + allocAmount;
      const newObBal = Math.max(0, ob.netPayable - newPaid);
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
      ob.status = newObStatus;

      appliedTotal += allocAmount;
      remainingCap -= allocAmount;
      appliedAllocations.push({
        allocationId: credAlloc.id,
        creditId: curCredit.id,
        obligationId: ob.id,
        feeMonth: ob.feeMonth,
        amount: allocAmount,
      });

      if (curCredit.balanceAmount <= 0) {
        creditIdx++;
      }
    }

    if (creditIdx >= activeCredits.length || remainingCap <= 0) {
      break;
    }
  }

  return { appliedTotal, appliedAllocations };
}

async function applyStudentCreditToObligations({
  tenantId,
  studentId,
  amountToApply,
  allocations,
  tx,
}) {
  const db = tx || prisma;
  if (amountToApply <= 0) return { appliedTotal: 0, appliedAllocations: [] };

  const summary = await getStudentCreditSummary(tenantId, studentId, db);
  if (summary.availableCredit < amountToApply) {
    throw new Error(
      `Requested credit usage (₹${amountToApply}) exceeds available credit (₹${summary.availableCredit}).`
    );
  }

  return autoApplyStudentCredits({
    tenantId,
    studentId,
    maxAmountToApply: amountToApply,
    tx: db,
  });
}

describe("Development Task 01: Advance Payment Ledger & Multi-Month Allocation", () => {
  const tenantCode = `ADV-TEST-${Date.now().toString().slice(-4)}`;
  let tenantId = "";
  let sessionId = "";
  let classId = "";
  let sectionId = "";
  let structureId = "";
  let studentId = "";
  let student2Id = "";
  let cashierUserId = "";

  // Test setup
  test("0. Setup Test Tenant, Session, Class, Fee Structure, and Students", async () => {
    const passwordHash = await bcrypt.hash("Pass@1234", 10);
    const tenant = await prisma.tenant.create({
      data: {
        name: "Advance Ledger Test Academy",
        code: tenantCode,
        slug: tenantCode.toLowerCase(),
        activationStatus: "ACTIVE",
        superAdminApproved: true,
        users: {
          create: [
            {
              name: "Cashier Test",
              email: `cashier.${tenantCode}@school.edu`,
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
            data: [{ name: "Tuition Fee" }, { name: "Transport Fee" }],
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
    cashierUserId = tenant.users[0].id;

    const cls = await prisma.class.create({
      data: { tenantId, name: "Class 9", displayOrder: 1 },
    });
    classId = cls.id;

    const sec = await prisma.section.create({
      data: { tenantId, classId, name: "A" },
    });
    sectionId = sec.id;

    const tuitionCat = tenant.feeCategories.find((c) => c.name === "Tuition Fee");
    const struct = await prisma.feeStructure.create({
      data: {
        tenantId,
        sessionId,
        classId,
        name: "Class 9 Monthly Structure",
        totalAmount: 15600,
        items: {
          create: {
            categoryId: tuitionCat.id,
            amount: 1300,
            frequency: "MONTHLY",
          },
        },
      },
    });
    structureId = struct.id;

    // Student 1: Multi-month test student
    const s1 = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-01`,
        name: "Aarav Sharma",
        fatherName: "Rajesh Sharma",
        mobile: "9876543210",
        address: "101 Civil Lines, Jaipur",
        admissionDate: new Date("2026-04-01"),
        status: "ACTIVE",
        enrollments: {
          create: {
            tenantId,
            sessionId,
            classId,
            sectionId,
            rollNumber: "01",
            status: "ACTIVE",
          },
        },
      },
    });
    studentId = s1.id;

    // Student 2: Advance credit & reversal test student
    const s2 = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-02`,
        name: "Ishita Verma",
        fatherName: "Vikram Verma",
        mobile: "9876543211",
        address: "204 Model Town, Jaipur",
        admissionDate: new Date("2026-04-01"),
        status: "ACTIVE",
        enrollments: {
          create: {
            tenantId,
            sessionId,
            classId,
            sectionId,
            rollNumber: "02",
            status: "ACTIVE",
          },
        },
      },
    });
    student2Id = s2.id;

    assert.ok(tenantId, "Tenant created");
    assert.ok(studentId, "Student 1 created");
    assert.ok(student2Id, "Student 2 created");
  });

  // Helper to create obligations
  async function createMonthlyObligations(sId, monthsWithAmounts) {
    const created = [];
    for (const item of monthsWithAmounts) {
      const ob = await prisma.studentFeeObligation.create({
        data: {
          tenantId,
          studentId: sId,
          sessionId,
          structureId,
          feeMonth: item.month,
          baseAmount: item.amount,
          transportAmount: 0,
          discountAmount: 0,
          netPayable: item.amount,
          paidAmount: 0,
          balanceAmount: item.amount,
          status: "UNPAID",
        },
      });
      created.push(ob);
    }
    return created;
  }

  // Helper to simulate payment collection engine logic
  async function collectPayment({
    sId,
    receiptNo,
    amount,
    method = "CASH",
    allocations,
    autoAllocate = true,
    applyCreditAmount = 0,
  }) {
    return await prisma.$transaction(async (tx) => {
      const cleanReceiptNo = String(receiptNo).trim();
      const existingReceipt = await tx.receipt.findFirst({
        where: { tenantId, receiptNumber: cleanReceiptNo },
      });
      if (existingReceipt) {
        throw new Error(`Receipt Number '${cleanReceiptNo}' already exists`);
      }

      // Check available credit
      const creditSummary = await getStudentCreditSummary(tenantId, sId, tx);
      if (applyCreditAmount > creditSummary.availableCredit) {
        throw new Error("Credit to apply exceeds available credit");
      }

      // 1. Apply credit if requested
      let actualCreditApplied = 0;
      if (applyCreditAmount > 0) {
        const creditResult = await autoApplyStudentCredits({
          tenantId,
          studentId: sId,
          sessionId,
          maxAmountToApply: applyCreditAmount,
          tx,
        });
        actualCreditApplied = creditResult.totalApplied;
      }

      // 2. Fetch fresh obligations
      const unpaidObs = await tx.studentFeeObligation.findMany({
        where: { tenantId, studentId: sId, balanceAmount: { gt: 0 } },
        orderBy: { createdAt: "asc" },
      });

      // 3. Allocate cash payment
      let allocationsToApply = [];
      let advanceCreditCreated = 0;

      if (autoAllocate) {
        let remainingCash = amount;
        for (const ob of unpaidObs) {
          if (remainingCash <= 0) break;
          const allocAmt = Math.min(remainingCash, ob.balanceAmount);
          if (allocAmt > 0) {
            allocationsToApply.push({ obligationId: ob.id, amount: allocAmt });
            remainingCash -= allocAmt;
          }
        }
        advanceCreditCreated = remainingCash;
      } else if (allocations) {
        let totalAllocated = 0;
        for (const a of allocations) {
          allocationsToApply.push(a);
          totalAllocated += a.amount;
        }
        advanceCreditCreated = Math.max(0, amount - totalAllocated);
      }

      // 4. Create Payment
      const payment = await tx.payment.create({
        data: {
          tenantId,
          studentId: sId,
          sessionId,
          receiptNumber: cleanReceiptNo,
          amount,
          paymentMethod: method,
          collectedByUserId: cashierUserId,
        },
      });

      // 5. Create PaymentAllocations and update obligations
      for (const a of allocationsToApply) {
        const targetOb = await tx.studentFeeObligation.findUnique({
          where: { id: a.obligationId },
        });
        if (!targetOb || a.amount > targetOb.balanceAmount) {
          throw new Error("Allocation amount exceeds obligation balance");
        }
        await tx.paymentAllocation.create({
          data: {
            paymentId: payment.id,
            obligationId: a.obligationId,
            allocatedAmount: a.amount,
          },
        });
        const newPaid = targetOb.paidAmount + a.amount;
        const newBal = targetOb.balanceAmount - a.amount;
        const newStatus = newBal === 0 ? "PAID" : newBal < targetOb.netPayable ? "PARTIAL" : "UNPAID";
        await tx.studentFeeObligation.update({
          where: { id: a.obligationId },
          data: { paidAmount: newPaid, balanceAmount: newBal, status: newStatus },
        });
      }

      // 6. Retain excess as Advance Credit
      let studentCredit = null;
      if (advanceCreditCreated > 0) {
        studentCredit = await tx.studentCredit.create({
          data: {
            tenantId,
            studentId: sId,
            paymentId: payment.id,
            amount: advanceCreditCreated,
            utilizedAmount: 0,
            balanceAmount: advanceCreditCreated,
            status: "ACTIVE",
          },
        });
      }

      // 7. Create unified Receipt
      const receipt = await tx.receipt.create({
        data: {
          tenantId,
          receiptNumber: cleanReceiptNo,
          paymentId: payment.id,
          issuedBy: "Cashier",
          metadataJson: JSON.stringify({
            allocations: allocationsToApply,
            advanceCreditCreated,
            creditApplied: actualCreditApplied,
          }),
        },
      });

      return {
        payment,
        receipt,
        allocationsToApply,
        advanceCreditCreated,
        studentCredit,
        actualCreditApplied,
      };
    });
  }

  // TEST 1: One payment clearing multiple months
  test("1. One payment clearing multiple months (₹3,000 against 4 months of ₹1,300)", async () => {
    // Student 1 has April, May, June, July at ₹1,300 each (Total ₹5,200)
    const obs = await createMonthlyObligations(studentId, [
      { month: "April", amount: 1300 },
      { month: "May", amount: 1300 },
      { month: "June", amount: 1300 },
      { month: "July", amount: 1300 },
    ]);
    assert.equal(obs.length, 4);

    // Pay ₹3,000 lump sum
    const result = await collectPayment({
      sId: studentId,
      receiptNo: `RCP-MULTI-${Date.now()}`,
      amount: 3000,
      autoAllocate: true,
    });

    assert.equal(result.payment.amount, 3000, "One unified payment record of ₹3,000");
    assert.equal(result.allocationsToApply.length, 3, "Allocated across April, May, and June");
    assert.equal(result.allocationsToApply[0].amount, 1300, "April fully covered (₹1,300)");
    assert.equal(result.allocationsToApply[1].amount, 1300, "May fully covered (₹1,300)");
    assert.equal(result.allocationsToApply[2].amount, 400, "June partially covered (₹400)");

    // Verify obligations in DB
    const april = await prisma.studentFeeObligation.findUnique({ where: { id: obs[0].id } });
    const may = await prisma.studentFeeObligation.findUnique({ where: { id: obs[1].id } });
    const june = await prisma.studentFeeObligation.findUnique({ where: { id: obs[2].id } });
    const july = await prisma.studentFeeObligation.findUnique({ where: { id: obs[3].id } });

    assert.equal(april.status, "PAID");
    assert.equal(april.balanceAmount, 0);
    assert.equal(may.status, "PAID");
    assert.equal(may.balanceAmount, 0);
    assert.equal(june.status, "PARTIAL");
    assert.equal(june.balanceAmount, 900);
    assert.equal(july.status, "UNPAID");
    assert.equal(july.balanceAmount, 1300);
  });

  // TEST 2: Partial allocation to the final month
  test("2. Partial allocation to the final month reduces balance accurately", async () => {
    // June had ₹1,300 due, now has ₹900 remaining
    const june = await prisma.studentFeeObligation.findFirst({
      where: { studentId, feeMonth: "June" },
    });
    assert.equal(june.paidAmount, 400);
    assert.equal(june.balanceAmount, 900);
    assert.equal(june.status, "PARTIAL");
  });

  // TEST 3 & 4: Payment greater than all existing dues & advance credit created correctly
  test("3 & 4. Payment greater than all existing dues (₹5,000 paid against ₹1,300 due) creates Advance Credit", async () => {
    // Student 2 has ₹1,300 due for April
    const [ob] = await createMonthlyObligations(student2Id, [{ month: "April", amount: 1300 }]);

    // Parent pays ₹5,000
    const result = await collectPayment({
      sId: student2Id,
      receiptNo: `RCP-ADV-${Date.now()}`,
      amount: 5000,
      autoAllocate: true,
    });

    assert.equal(result.payment.amount, 5000, "Payment record represents full ₹5,000");
    assert.equal(result.receipt.receiptNumber, result.payment.receiptNumber);
    assert.equal(result.advanceCreditCreated, 3700, "Excess ₹3,700 recognized as advance credit");
    assert.ok(result.studentCredit, "StudentCredit record created");
    assert.equal(result.studentCredit.balanceAmount, 3700);
    assert.equal(result.studentCredit.status, "ACTIVE");

    // April obligation is fully paid
    const updatedOb = await prisma.studentFeeObligation.findUnique({ where: { id: ob.id } });
    assert.equal(updatedOb.status, "PAID");
    assert.equal(updatedOb.balanceAmount, 0);

    // Check student credit summary
    const summary = await getStudentCreditSummary(tenantId, student2Id, prisma);
    assert.equal(summary.availableCredit, 3700);
    assert.equal(summary.totalCredit, 3700);
    assert.equal(summary.totalUtilized, 0);
  });

  // TEST 5: Advance credit applied to a new obligation
  test("5. Advance credit automatically applied to newly generated obligation", async () => {
    // Now May fee of ₹1,300 is generated for Student 2
    const [mayOb] = await createMonthlyObligations(student2Id, [{ month: "May", amount: 1300 }]);
    assert.equal(mayOb.balanceAmount, 1300);

    // Auto-apply advance credits
    const applyResult = await autoApplyStudentCredits({
      tenantId,
      studentId: student2Id,
      sessionId,
      tx: prisma,
    });

    assert.equal(applyResult.appliedTotal, 1300, "₹1,300 applied from advance credit");

    // May obligation should now be fully paid
    const updatedMay = await prisma.studentFeeObligation.findUnique({ where: { id: mayOb.id } });
    assert.equal(updatedMay.status, "PAID");
    assert.equal(updatedMay.balanceAmount, 0);
    assert.equal(updatedMay.paidAmount, 1300);

    // Remaining advance credit should now be ₹2,400 (₹3,700 - ₹1,300)
    const summary = await getStudentCreditSummary(tenantId, student2Id, prisma);
    assert.equal(summary.availableCredit, 2400);
    assert.equal(summary.totalUtilized, 1300);
  });

  // TEST 6: Partial credit utilization
  test("6. Partial credit utilization (e.g. ₹500 fee against ₹2,400 credit leaves ₹1,900 credit)", async () => {
    // June fee obligation of ₹500
    const [juneOb] = await createMonthlyObligations(student2Id, [{ month: "June", amount: 500 }]);

    const applyResult = await autoApplyStudentCredits({
      tenantId,
      studentId: student2Id,
      sessionId,
      tx: prisma,
    });

    assert.equal(applyResult.appliedTotal, 500, "₹500 applied");

    const updatedJune = await prisma.studentFeeObligation.findUnique({ where: { id: juneOb.id } });
    assert.equal(updatedJune.status, "PAID");
    assert.equal(updatedJune.balanceAmount, 0);

    const summary = await getStudentCreditSummary(tenantId, student2Id, prisma);
    assert.equal(summary.availableCredit, 1900); // 2400 - 500
    assert.equal(summary.totalUtilized, 1800);   // 1300 + 500
  });

  // TEST 7: Preventing duplicate credit allocation
  test("7. Preventing duplicate credit allocation beyond available balance", async () => {
    const summary = await getStudentCreditSummary(tenantId, student2Id, prisma);
    const available = summary.availableCredit; // 1900

    // Create an obligation of ₹5,000 (greater than available credit)
    const [bigOb] = await createMonthlyObligations(student2Id, [{ month: "July", amount: 5000 }]);

    // Attempting to apply more than available credit
    await assert.rejects(
      async () => {
        await applyStudentCreditToObligations({
          tenantId,
          studentId: student2Id,
          amountToApply: available + 1000, // over-allocation attempt
          tx: prisma,
        });
      },
      /exceeds available credit/,
      "Must reject credit application exceeding available balance"
    );

    // Applying exactly available credit
    const res = await autoApplyStudentCredits({
      tenantId,
      studentId: student2Id,
      sessionId,
      tx: prisma,
    });

    assert.equal(res.appliedTotal, available, "Applies up to available credit only");

    // Now available credit should be 0 and status EXHAUSTED
    const finalSummary = await getStudentCreditSummary(tenantId, student2Id, prisma);
    assert.equal(finalSummary.availableCredit, 0);

    // Obligation balance should be 5000 - 1900 = 3100
    const updatedBig = await prisma.studentFeeObligation.findUnique({ where: { id: bigOb.id } });
    assert.equal(updatedBig.balanceAmount, 3100);
    assert.equal(updatedBig.status, "PARTIAL");
  });

  // TEST 8: Payment reversal with advance credit
  test("8. Payment reversal with advance credit rolls back credit allocations cleanly", async () => {
    // Create a new fresh student for isolated reversal test
    const sRev = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-REV`,
        name: "Reversal Test Student",
        fatherName: "Father",
        mobile: "9876543299",
        address: "505 Malviya Nagar, Jaipur",
        admissionDate: new Date("2026-04-01"),
        status: "ACTIVE",
      },
    });

    const [ob1] = await createMonthlyObligations(sRev.id, [{ month: "April", amount: 1000 }]);

    // Student pays ₹3,000 (₹1,000 pays April, ₹2,000 retained as advance credit)
    const collection = await collectPayment({
      sId: sRev.id,
      receiptNo: `RCP-REV-${Date.now()}`,
      amount: 3000,
      autoAllocate: true,
    });

    assert.equal(collection.advanceCreditCreated, 2000);

    // Next, an obligation for May is created and utilizes ₹500 from that credit
    const [ob2] = await createMonthlyObligations(sRev.id, [{ month: "May", amount: 1000 }]);
    await autoApplyStudentCredits({
      tenantId,
      studentId: sRev.id,
      sessionId,
      maxAmountToApply: 500,
      tx: prisma,
    });

    const ob2Before = await prisma.studentFeeObligation.findUnique({ where: { id: ob2.id } });
    assert.equal(ob2Before.paidAmount, 500);
    assert.equal(ob2Before.balanceAmount, 500);

    // Now execute payment reversal transaction (as implemented in DELETE /api/fees/payments/[id])
    await prisma.$transaction(async (tx) => {
      const paymentToRevert = await tx.payment.findUnique({
        where: { id: collection.payment.id },
        include: {
          allocations: true,
          advanceCredits: {
            include: { allocations: true },
          },
        },
      });

      // 1. Revert credit allocations
      for (const advCredit of paymentToRevert.advanceCredits) {
        for (const cAlloc of advCredit.allocations) {
          const targetOb = await tx.studentFeeObligation.findUnique({
            where: { id: cAlloc.obligationId },
          });
          if (targetOb) {
            const restoredPaid = Math.max(0, targetOb.paidAmount - cAlloc.allocatedAmount);
            const restoredBal = Math.min(targetOb.netPayable, targetOb.balanceAmount + cAlloc.allocatedAmount);
            const restoredStatus = restoredBal === targetOb.netPayable ? "UNPAID" : restoredBal > 0 ? "PARTIAL" : "PAID";
            await tx.studentFeeObligation.update({
              where: { id: targetOb.id },
              data: { paidAmount: restoredPaid, balanceAmount: restoredBal, status: restoredStatus },
            });
          }
        }
        await tx.creditAllocation.deleteMany({ where: { creditId: advCredit.id } });
        await tx.studentCredit.delete({ where: { id: advCredit.id } });
      }

      // 2. Revert direct payment allocations
      for (const pAlloc of paymentToRevert.allocations) {
        const targetOb = await tx.studentFeeObligation.findUnique({
          where: { id: pAlloc.obligationId },
        });
        if (targetOb) {
          const restoredPaid = Math.max(0, targetOb.paidAmount - pAlloc.allocatedAmount);
          const restoredBal = Math.min(targetOb.netPayable, targetOb.balanceAmount + pAlloc.allocatedAmount);
          const restoredStatus = restoredBal === targetOb.netPayable ? "UNPAID" : restoredBal > 0 ? "PARTIAL" : "PAID";
          await tx.studentFeeObligation.update({
            where: { id: targetOb.id },
            data: { paidAmount: restoredPaid, balanceAmount: restoredBal, status: restoredStatus },
          });
        }
      }

      await tx.paymentAllocation.deleteMany({ where: { paymentId: paymentToRevert.id } });
      await tx.receipt.deleteMany({ where: { paymentId: paymentToRevert.id } });
      await tx.payment.delete({ where: { id: paymentToRevert.id } });
    });

    // Verify obligations restored
    const ob1After = await prisma.studentFeeObligation.findUnique({ where: { id: ob1.id } });
    assert.equal(ob1After.status, "UNPAID");
    assert.equal(ob1After.balanceAmount, 1000);
    assert.equal(ob1After.paidAmount, 0);

    const ob2After = await prisma.studentFeeObligation.findUnique({ where: { id: ob2.id } });
    assert.equal(ob2After.status, "UNPAID");
    assert.equal(ob2After.balanceAmount, 1000);
    assert.equal(ob2After.paidAmount, 0);

    // Verify student has no active credits left
    const revSummary = await getStudentCreditSummary(tenantId, sRev.id, prisma);
    assert.equal(revSummary.availableCredit, 0);
  });

  // TEST 9: Database rollback after simulated failed transaction
  test("9. Database rollback after simulated failed transaction preserves atomicity", async () => {
    const sFail = await prisma.student.create({
      data: {
        tenantId,
        admissionNumber: `ADM-${tenantCode}-FAIL`,
        name: "Fail Test Student",
        fatherName: "Father",
        mobile: "9876543288",
        address: "707 Tonk Road, Jaipur",
        admissionDate: new Date("2026-04-01"),
        status: "ACTIVE",
      },
    });

    const [ob] = await createMonthlyObligations(sFail.id, [{ month: "April", amount: 1000 }]);
    const testReceipt = `RCP-FAIL-${Date.now()}`;

    // Run transaction that intentionally throws mid-way
    await assert.rejects(
      async () => {
        await prisma.$transaction(async (tx) => {
          await tx.payment.create({
            data: {
              tenantId,
              studentId: sFail.id,
              sessionId,
              receiptNumber: testReceipt,
              amount: 1000,
              paymentMethod: "CASH",
              collectedByUserId: cashierUserId,
            },
          });
          // Update obligation
          await tx.studentFeeObligation.update({
            where: { id: ob.id },
            data: { paidAmount: 1000, balanceAmount: 0, status: "PAID" },
          });
          // Throw artificial error before commit
          throw new Error("Simulated network/system failure");
        });
      },
      /Simulated network\/system failure/
    );

    // Verify nothing was persisted
    const paymentCheck = await prisma.payment.findFirst({
      where: { tenantId, receiptNumber: testReceipt },
    });
    assert.equal(paymentCheck, null, "Payment rolled back");

    const obCheck = await prisma.studentFeeObligation.findUnique({ where: { id: ob.id } });
    assert.equal(obCheck.status, "UNPAID", "Obligation remains UNPAID");
    assert.equal(obCheck.balanceAmount, 1000);
  });

  // TEST 10: Financial report & dashboard total verification
  test("10. Financial report verification (cash counted once, credit usage not double-counted)", async () => {
    // Check all payments in tenant
    const payments = await prisma.payment.findMany({
      where: { tenantId },
      include: { allocations: true, advanceCredits: true },
    });

    for (const p of payments) {
      const sumAllocations = p.allocations.reduce((s, a) => s + a.allocatedAmount, 0);
      const sumCreditCreated = p.advanceCredits.reduce((s, c) => s + c.amount, 0);
      assert.equal(
        p.amount,
        sumAllocations + sumCreditCreated,
        `Strict Financial Invariant: Payment amount (${p.amount}) = Allocations (${sumAllocations}) + Advance Credit Created (${sumCreditCreated})`
      );
    }

    // Check credit allocations: they must point to StudentCredit, NOT creating new Payment rows
    const creditAllocations = await prisma.creditAllocation.findMany({
      where: { credit: { tenantId } },
      include: { credit: true },
    });
    for (const ca of creditAllocations) {
      assert.ok(ca.creditId, "Credit allocation links to existing StudentCredit");
      assert.ok(ca.allocatedAmount > 0, "Credit allocation amount is positive");
    }
  });

  // TEST 11: Concurrent / duplicate payment submission check (enforces receipt number uniqueness)
  test("11. Receipt number uniqueness is strictly enforced per tenant", async () => {
    const duplicateReceiptNo = `DUP-REC-${Date.now()}`;

    // First collection succeeds
    await collectPayment({
      sId: studentId,
      receiptNo: duplicateReceiptNo,
      amount: 100,
      autoAllocate: true,
    });

    // Second collection with same receipt number must fail
    await assert.rejects(
      async () => {
        await collectPayment({
          sId: studentId,
          receiptNo: duplicateReceiptNo,
          amount: 200,
          autoAllocate: true,
        });
      },
      /already exists/,
      "Must reject duplicate receipt number"
    );
  });

  // TEST 12: No negative obligation balance invariant (balanceAmount >= 0)
  test("12. Invariant: obligation balanceAmount is never negative", async () => {
    const allTenantObligations = await prisma.studentFeeObligation.findMany({
      where: { tenantId },
    });

    for (const ob of allTenantObligations) {
      assert.ok(
        ob.balanceAmount >= 0,
        `Obligation ${ob.id} (${ob.feeMonth}) balanceAmount (${ob.balanceAmount}) must be >= 0`
      );
      assert.ok(
        ob.paidAmount <= ob.netPayable,
        `Obligation ${ob.id} (${ob.feeMonth}) paidAmount (${ob.paidAmount}) cannot exceed netPayable (${ob.netPayable})`
      );
    }
  });

  // Cleanup
  after(async () => {
    await prisma.creditAllocation.deleteMany({ where: { credit: { tenantId } } });
    await prisma.studentCredit.deleteMany({ where: { tenantId } });
    await prisma.receipt.deleteMany({ where: { tenantId } });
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
