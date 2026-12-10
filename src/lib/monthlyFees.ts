import { prisma } from "./prisma";
import {
  ACADEMIC_MONTHS,
  getAcademicMonthIndex,
  getApplicableMonthsForStudent,
  getAcademicMonthBillingDate,
} from "./utils";
import { autoApplyStudentCredits } from "./credits";
import { resolveStudentFeeAssessment } from "./feeOverrides";
export {
  ACADEMIC_MONTHS,
  getAcademicMonthIndex,
  getApplicableMonthsForStudent,
  getAcademicMonthBillingDate,
  type AcademicMonth,
} from "./utils";

export interface GenerateMonthlyFeesParams {
  tenantId: string;
  studentId: string;
  sessionId: string;
  classId: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx?: any;
}

/**
 * Automatically initializes month-by-month fee obligations for a student
 * calculated strictly from their admission date till present.
 * Any past months prior to admission are cleaned up and excluded.
 */
export async function generateStudentMonthlyFeeObligations({
  tenantId,
  studentId,
  sessionId,
  classId,
  tx,
}: GenerateMonthlyFeesParams) {
  const db = tx || prisma;

  // 1. Fetch student admission date and commute profile
  const student = await db.student.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      admissionDate: true,
      commuteMethod: true,
      transportStop: true,
      transportFee: true,
    },
  });

  if (!student) return;

  const isTransport =
    student.commuteMethod === "SCHOOL_BUS" ||
    student.commuteMethod === "VAN" ||
    student.commuteMethod === "AUTO";

  const monthlyTransportFee = isTransport ? Number(student.transportFee) || 0 : 0;

  // 2. Determine applicable months from admission date till present
  const applicableMonths = getApplicableMonthsForStudent(
    student.admissionDate || new Date(),
    new Date()
  );

  // Fetch session details for accurate academic billing dates
  const session = await db.academicSession.findUnique({
    where: { id: sessionId },
    select: { startDate: true },
  });
  const sessionStartDate = session?.startDate || new Date();

  // 3. Clean up any unpaid obligations for months that are NOT applicable
  // (e.g. past months prior to admission date or future months beyond present)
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

  // 4. Generate / sync obligations strictly for applicable months using effective-date versioning
  for (let idx = 0; idx < applicableMonths.length; idx++) {
    const month = applicableMonths[idx];
    const isFirstMonth = idx === 0;

    // Resolve exact billing date for this specific month (e.g. April 1, September 1)
    const monthBillingDate = getAcademicMonthBillingDate(month, sessionStartDate);

    // Resolve fee assessment for this specific billing period against active fee structure version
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
        obligationType: "REGULAR",
      },
    });

    if (existing) {
      // Historical financial integrity:
      // NEVER alter already paid or partially paid demands!
      // NEVER alter demands with concessions or existing payments.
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
        obligationType: "REGULAR",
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

  // 6. Policy: Automatically apply available advance credit to newly generated fee obligations
  await autoApplyStudentCredits({
    tenantId,
    studentId,
    sessionId,
    tx: db,
  });
}

/**
 * Updates transport fees across all unpaid monthly obligations when a student's
 * commute method or transport fee is updated.
 */
export async function updateStudentMonthlyTransportFee({
  tenantId,
  studentId,
  sessionId,
  commuteMethod,
  transportFee,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx,
}: {
  tenantId: string;
  studentId: string;
  sessionId: string;
  commuteMethod: string;
  transportFee: number;
  tx?: any;
}) {
  const db = tx || prisma;

  const isTransport =
    commuteMethod === "SCHOOL_BUS" || commuteMethod === "VAN" || commuteMethod === "AUTO";
  const newMonthlyTransport = isTransport ? Number(transportFee) || 0 : 0;

  // Find all unpaid or partially paid obligations for this student in the session
  const obligations = await db.studentFeeObligation.findMany({
    where: {
      tenantId,
      studentId,
      sessionId,
      obligationType: "REGULAR",
      status: { in: ["UNPAID", "PARTIAL"] },
    },
  });

  for (const ob of obligations) {
    const oldTransport = ob.transportAmount || 0;
    const diff = newMonthlyTransport - oldTransport;
    if (diff === 0) continue;

    const newBase = Math.max(0, ob.baseAmount + diff);
    const newNet = Math.max(0, newBase - ob.discountAmount);
    const newBalance = Math.max(0, newNet - ob.paidAmount);
    const newStatus =
      newBalance <= 0
        ? ob.paidAmount > 0
          ? "PAID"
          : "UNPAID"
        : ob.paidAmount > 0
        ? "PARTIAL"
        : "UNPAID";

    await db.studentFeeObligation.update({
      where: { id: ob.id },
      data: {
        transportAmount: newMonthlyTransport,
        baseAmount: newBase,
        netPayable: newNet,
        balanceAmount: newBalance,
        status: newStatus,
      },
    });
  }
}
