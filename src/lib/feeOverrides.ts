import { prisma } from "./prisma";
import { ACADEMIC_MONTHS, AcademicMonth } from "./utils";

export interface AssessedFeeItem {
  categoryId: string;
  categoryName: string;
  frequency: string;
  standardAmount: number;
  assessedAmount: number;
  overrideType: "STANDARD" | "CUSTOM_AMOUNT" | "EXEMPTION" | "ADDITIONAL_FEE";
  difference: number;
  overrideId?: string;
  reason?: string;
  effectiveFrom?: string;
  effectiveTo?: string | null;
}

export interface StudentFeeAssessmentResult {
  structureId?: string;
  structureName?: string;
  structureVersionId?: string;
  versionNumber?: number;
  classStandardMonthly: number;
  studentCustomizedMonthly: number;
  monthlyTransportFee: number;
  oneTimeAdmissionFee: number;
  totalNetMonthly: number;
  items: AssessedFeeItem[];
  activeOverridesCount: number;
}

/**
 * Resolves the final assessed fee schedule for a student for a specific academic session and date.
 * Precedence Order:
 * 1. Student-specific fee override (CUSTOM_AMOUNT, EXEMPTION, ADDITIONAL_FEE)
 * 2. Class-wise fee structure standard items
 * 3. Zero ONLY when explicitly exempted
 * Concessions and transport fees are kept separate and calculated cleanly.
 */
export async function resolveStudentFeeAssessment({
  tenantId,
  studentId,
  sessionId,
  classId,
  targetDate = new Date(),
  tx,
}: {
  tenantId: string;
  studentId: string;
  sessionId: string;
  classId: string;
  targetDate?: Date;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx?: any;
}): Promise<StudentFeeAssessmentResult> {
  const db = tx || prisma;

  // 1. Fetch student's commute method and transport fee
  const student = await db.student.findUnique({
    where: { id: studentId },
    select: {
      commuteMethod: true,
      transportFee: true,
    },
  });

  const isTransport =
    student?.commuteMethod === "SCHOOL_BUS" ||
    student?.commuteMethod === "VAN" ||
    student?.commuteMethod === "AUTO";
  const monthlyTransportFee = isTransport ? Number(student?.transportFee) || 0 : 0;

  // 2. Fetch class-wise standard fee structure with active version for targetDate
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

  // 3. Fetch active student-specific fee overrides for this session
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

  // Filter overrides active on targetDate
  const activeOverrides = overrides.filter((ov: any) => {
    const from = new Date(ov.effectiveFrom);
    if (from > targetDate) return false;
    if (ov.effectiveTo) {
      const to = new Date(ov.effectiveTo);
      if (to < targetDate) return false;
    }
    return true;
  });

  // Map active overrides by categoryId
  const overrideMap = new Map<string, any>();
  for (const ov of activeOverrides) {
    // latest override for category takes precedence if multiple exist
    if (!overrideMap.has(ov.categoryId)) {
      overrideMap.set(ov.categoryId, ov);
    }
  }

  const items: AssessedFeeItem[] = [];
  const processedCategoryIds = new Set<string>();

  let classStandardMonthly = 0;
  let studentCustomizedMonthly = 0;
  let oneTimeAdmissionFee = 0;

  // 4. Process standard structure items first
  if (standardItems && standardItems.length > 0) {
    for (const stItem of standardItems) {
      const catId = stItem.categoryId;
      processedCategoryIds.add(catId);
      const standardAmt = stItem.amount;
      const freq = stItem.frequency || "MONTHLY";

      // Track standard class monthly total
      if (freq === "MONTHLY") {
        classStandardMonthly += standardAmt;
      } else if (freq === "QUARTERLY") {
        classStandardMonthly += Math.round(standardAmt / 3);
      }

      const override = overrideMap.get(catId);

      if (override) {
        if (override.overrideType === "EXEMPTION") {
          // Rule B: Complete exemption -> 0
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
          // Rule A: Custom fixed amount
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
        // Standard item unchanged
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

  // 5. Process additional recurring fee heads (categories not in standard class structure)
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

  // Fallback if class structure total is single lumped amount
  if (items.length === 0 && structure && structure.totalAmount > 0) {
    const lumped = Math.round(structure.totalAmount / 12);
    classStandardMonthly = lumped;
    studentCustomizedMonthly = lumped;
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
