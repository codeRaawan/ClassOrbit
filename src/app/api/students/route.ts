import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatPhoneValue } from "@/lib/excel";
import { generateStudentMonthlyFeeObligations } from "@/lib/monthlyFees";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "student:read");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const searchParams = req.nextUrl.searchParams;

  const search = searchParams.get("search") || "";
  const classId = searchParams.get("classId");
  const sectionId = searchParams.get("sectionId");
  const sessionId = searchParams.get("sessionId");
  const feeStatus = searchParams.get("feeStatus");
  const gender = searchParams.get("gender");
  const page = parseInt(searchParams.get("page") || "1", 10);
  const limit = parseInt(searchParams.get("limit") || "50", 10);
  const skip = (page - 1) * limit;

  // Find target session (either specified or current active)
  let targetSessionId = sessionId;
  if (!targetSessionId) {
    const curSession = await prisma.academicSession.findFirst({
      where: { tenantId, isCurrent: true },
    });
    targetSessionId = curSession?.id || null;
  }

  // Build Prisma where clause
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {
    tenantId,
    isDeleted: false,
    status: { notIn: ["DELETED", "ARCHIVED"] },
  };

  if (search.trim()) {
    const s = search.trim();
    where.OR = [
      { name: { contains: s } },
      { admissionNumber: { contains: s } },
      { fatherName: { contains: s } },
      { mobile: { contains: s } },
    ];
  }

  if (gender) {
    where.gender = gender;
  }

  // Enrollment filter
  if (targetSessionId || classId || sectionId) {
    where.enrollments = {
      some: {
        ...(targetSessionId && { sessionId: targetSessionId }),
        ...(classId && { classId }),
        ...(sectionId && { sectionId }),
        status: "ACTIVE",
      },
    };
  }

  // Fee Status filter
  if (feeStatus && targetSessionId) {
    where.obligations = {
      some: {
        sessionId: targetSessionId,
        status: feeStatus,
      },
    };
  }

  const [total, students] = await Promise.all([
    prisma.student.count({ where }),
    prisma.student.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        enrollments: {
          where: targetSessionId ? { sessionId: targetSessionId } : undefined,
          include: {
            class: true,
            section: true,
            session: true,
          },
          take: 1,
        },
        obligations: {
          where: targetSessionId ? { sessionId: targetSessionId } : undefined,
        },
      },
    }),
  ]);

  const items = students.map((s) => {
    const activeEnrollment = s.enrollments[0];
    const obs = s.obligations || [];
    const totalObligation = obs.reduce((sum, o) => sum + (o.netPayable || 0), 0);
    const paidAmount = obs.reduce((sum, o) => sum + (o.paidAmount || 0), 0);
    const balanceAmount = obs.reduce((sum, o) => sum + (o.balanceAmount || 0), 0);
    const feeStatus =
      obs.length === 0
        ? undefined
        : balanceAmount <= 0
        ? "PAID"
        : paidAmount > 0
        ? "PARTIAL"
        : "UNPAID";

    return {
      id: s.id,
      admissionNumber: s.admissionNumber,
      admissionDate: s.admissionDate.toISOString().split("T")[0],
      name: s.name,
      fatherName: s.fatherName,
      motherName: s.motherName,
      dob: s.dob ? s.dob.toISOString().split("T")[0] : null,
      gender: s.gender,
      mobile: s.mobile,
      address: s.address,
      commuteMethod: s.commuteMethod || "SELF",
      transportStop: s.transportStop || null,
      transportFee: s.transportFee || 0,
      avatarUrl: s.avatarUrl,
      status: s.status,
      enrollment: activeEnrollment
        ? {
            id: activeEnrollment.id,
            sessionId: activeEnrollment.sessionId,
            sessionName: activeEnrollment.session.name,
            classId: activeEnrollment.classId,
            className: activeEnrollment.class.name,
            sectionId: activeEnrollment.sectionId,
            sectionName: activeEnrollment.section.name,
            rollNumber: activeEnrollment.rollNumber,
            status: activeEnrollment.status,
          }
        : null,
      feeSummary: obs.length > 0
        ? {
            totalObligation,
            paidAmount,
            balanceAmount,
            status: feeStatus as "UNPAID" | "PARTIAL" | "PAID" | "OVERDUE",
          }
        : undefined,
    };
  });

  return NextResponse.json({
    success: true,
    data: items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "student:write");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const {
      admissionNumber,
      name,
      fatherName,
      motherName,
      dob,
      gender,
      mobile,
      address,
      commuteMethod = "SELF",
      transportStop,
      transportFee = 0,
      avatarUrl,
      classId,
      sectionId,
      sessionId,
      rollNumber,
      admissionDate,
    } = body;

    if (!name || !fatherName || !mobile || !address || !classId || !sectionId) {
      return NextResponse.json(
        { success: false, error: "Missing required student or enrollment fields" },
        { status: 400 }
      );
    }

    const cleanMobile = formatPhoneValue(mobile);
    if (!cleanMobile || cleanMobile.length < 8) {
      return NextResponse.json(
        { success: false, error: "Invalid mobile phone number format" },
        { status: 400 }
      );
    }

    // Determine target academic session
    let targetSessionId = sessionId;
    if (!targetSessionId) {
      const cur = await prisma.academicSession.findFirst({
        where: { tenantId, isCurrent: true },
      });
      if (!cur) {
        return NextResponse.json(
          { success: false, error: "No active academic session found" },
          { status: 400 }
        );
      }
      targetSessionId = cur.id;
    }

    // Auto-generate Admission Number if empty
    let admNo = admissionNumber ? admissionNumber.trim().toUpperCase() : "";
    if (!admNo) {
      const count = await prisma.student.count({ where: { tenantId } });
      const year = new Date().getFullYear();
      admNo = `ADM-${year}-${String(count + 1).padStart(4, "0")}`;
    }

    // Check duplicate admission number
    const existingAdm = await prisma.student.findUnique({
      where: { tenantId_admissionNumber: { tenantId, admissionNumber: admNo } },
    });
    if (existingAdm) {
      return NextResponse.json(
        { success: false, error: `Admission number '${admNo}' already exists` },
        { status: 409 }
      );
    }

    // Atomic student creation + enrollment + fee obligation attachment
    const newStudent = await prisma.$transaction(async (tx) => {
      const student = await tx.student.create({
        data: {
          tenantId,
          admissionNumber: admNo,
          name: name.trim(),
          fatherName: fatherName.trim(),
          motherName: motherName ? motherName.trim() : null,
          dob: dob ? new Date(dob) : null,
          gender: gender || null,
          mobile: cleanMobile,
          address: address.trim(),
          commuteMethod: commuteMethod || "SELF",
          transportStop: transportStop ? String(transportStop).trim() : null,
          transportFee: Number(transportFee) || 0,
          avatarUrl: avatarUrl ? avatarUrl.trim() : null,
          admissionDate: admissionDate ? new Date(admissionDate) : new Date(),
          status: "ACTIVE",
        },
      });

      // Enrollment
      await tx.studentEnrollment.create({
        data: {
          tenantId,
          studentId: student.id,
          sessionId: targetSessionId,
          classId,
          sectionId,
          rollNumber: rollNumber ? String(rollNumber).trim() : null,
          status: "ACTIVE",
        },
      });

      // Automatically generate month-by-month fee obligations with monthly transport fee
      await generateStudentMonthlyFeeObligations({
        tenantId,
        studentId: student.id,
        sessionId: targetSessionId,
        classId,
        tx,
      });

      return student;
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: "CREATE",
        entityType: "STUDENT",
        entityId: newStudent.id,
        detailsJson: JSON.stringify({ name: newStudent.name, admissionNumber: admNo }),
      },
    });

    return NextResponse.json({ success: true, student: newStudent });
  } catch (err: unknown) {
    console.error("Create student error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to create student record" },
      { status: 500 }
    );
  }
}
