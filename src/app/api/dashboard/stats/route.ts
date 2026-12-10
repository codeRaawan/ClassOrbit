import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  // Super Admin view
  if (user.role === "SUPER_ADMIN") {
    const [totalTenants, activeSubscriptions, totalUsers] = await Promise.all([
      prisma.tenant.count(),
      prisma.subscription.count({ where: { status: "ACTIVE" } }),
      prisma.user.count(),
    ]);

    const tenants = await prisma.tenant.findMany({
      take: 10,
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: { students: true, users: true },
        },
      },
    });

    return NextResponse.json({
      success: true,
      role: "SUPER_ADMIN",
      stats: {
        totalTenants,
        activeSubscriptions,
        totalUsers,
        tenants,
      },
    });
  }

  const tenantId = enforceTenantIsolation(user);

  // Active Session & Tenant Info
  const [activeSession, currentTenant, staffMembers] = await Promise.all([
    prisma.academicSession.findFirst({
      where: { tenantId, isCurrent: true },
    }),
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        name: true,
        code: true,
        logoUrl: true,
        coverUrl: true,
        address: true,
        phone: true,
        email: true,
        currencySymbol: true,
      },
    }),
    prisma.user.findMany({
      where: { tenantId, isDeleted: false },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        avatarUrl: true,
        status: true,
      },
    }),
  ]);

  const sessionId = activeSession?.id;

  // Student Personal Dashboard
  if (user.role === "STUDENT") {
    const student = await prisma.student.findFirst({
      where: { tenantId, userId: user.userId },
      include: {
        enrollments: {
          where: sessionId ? { sessionId } : undefined,
          include: { class: true, section: true, session: true },
          take: 1,
        },
        obligations: {
          where: sessionId ? { sessionId } : undefined,
          include: { structure: true },
        },
        payments: {
          orderBy: { paidAt: "desc" },
          include: { receipt: true },
        },
      },
    });

    if (!student) {
      return NextResponse.json(
        { success: false, error: "Student profile not found" },
        { status: 404 }
      );
    }

    const en = student.enrollments[0];
    const obs = student.obligations || [];
    const totalBase = obs.reduce((sum, o) => sum + (o.baseAmount || 0), 0);
    const totalDiscount = obs.reduce((sum, o) => sum + (o.discountAmount || 0), 0);
    const totalNet = obs.reduce((sum, o) => sum + (o.netPayable || 0), 0);
    const totalPaid = obs.reduce((sum, o) => sum + (o.paidAmount || 0), 0);
    const totalBalance = obs.reduce((sum, o) => sum + (o.balanceAmount || 0), 0);
    const feeStatus =
      obs.length === 0
        ? "NO_FEE_RECORD"
        : totalBalance <= 0
        ? "PAID"
        : totalPaid > 0
        ? "PARTIAL"
        : "UNPAID";

    return NextResponse.json({
      success: true,
      role: "STUDENT",
      tenant: currentTenant,
      data: {
        student: {
          id: student.id,
          admissionNumber: student.admissionNumber,
          name: student.name,
          fatherName: student.fatherName,
          motherName: student.motherName,
          mobile: student.mobile,
          dob: student.dob ? student.dob.toISOString().split("T")[0] : null,
          address: student.address,
          gender: student.gender,
          avatarUrl: student.avatarUrl,
        },
        session: {
          id: en?.session.id || "",
          name: en?.session.name || "N/A",
        },
        classInfo: {
          className: en?.class.name || "N/A",
          sectionName: en?.section.name || "N/A",
          rollNumber: en?.rollNumber || "—",
        },
        feeSummary: {
          baseAmount: totalBase,
          discountAmount: totalDiscount,
          netPayable: totalNet,
          paidAmount: totalPaid,
          balanceAmount: totalBalance,
          status: feeStatus,
        },
        payments: student.payments.map((p) => ({
          id: p.id,
          receiptNumber: p.receiptNumber,
          amount: p.amount,
          paymentMethod: p.paymentMethod,
          paidAt: p.paidAt.toISOString(),
          transactionRef: p.transactionRef,
        })),
      },
    });
  }

  // Accountant Dashboard
  if (user.role === "ACCOUNTANT") {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    const [todayPayments, monthPayments, obligations, recentPayments] = await Promise.all([
      prisma.payment.aggregate({
        where: { tenantId, paidAt: { gte: today } },
        _sum: { amount: true },
      }),
      prisma.payment.aggregate({
        where: { tenantId, paidAt: { gte: firstDayOfMonth } },
        _sum: { amount: true },
      }),
      prisma.studentFeeObligation.findMany({
        where: {
          tenantId,
          ...(sessionId && { sessionId }),
        },
        include: {
          student: {
            include: {
              enrollments: {
                where: sessionId ? { sessionId } : undefined,
                include: { class: true, section: true },
                take: 1,
              },
            },
          },
        },
      }),
      prisma.payment.findMany({
        where: { tenantId },
        orderBy: { paidAt: "desc" },
        take: 10,
        include: {
          student: {
            include: {
              enrollments: {
                where: sessionId ? { sessionId } : undefined,
                include: { class: true },
                take: 1,
              },
            },
          },
        },
      }),
    ]);

    const totalOutstanding = obligations.reduce((sum, o) => sum + o.balanceAmount, 0);
    const defaulters = obligations
      .filter((o) => o.balanceAmount > 0)
      .slice(0, 10)
      .map((o) => ({
        studentId: o.studentId,
        admissionNumber: o.student.admissionNumber,
        studentName: o.student.name,
        fatherName: o.student.fatherName,
        mobile: o.student.mobile,
        className: o.student.enrollments[0]?.class.name || "N/A",
        sectionName: o.student.enrollments[0]?.section.name || "N/A",
        balanceAmount: o.balanceAmount,
        status: o.status,
      }));

    return NextResponse.json({
      success: true,
      role: "ACCOUNTANT",
      tenant: currentTenant,
      staff: staffMembers,
      stats: {
        todayCollection: todayPayments._sum.amount || 0,
        monthlyCollection: monthPayments._sum.amount || 0,
        totalOutstanding,
        defaultersCount: obligations.filter((o) => o.balanceAmount > 0).length,
        recentPayments: recentPayments.map((p) => ({
          id: p.id,
          receiptNumber: p.receiptNumber,
          studentName: p.student.name,
          className: p.student.enrollments[0]?.class.name || "N/A",
          amount: p.amount,
          paymentMethod: p.paymentMethod,
          paidAt: p.paidAt.toISOString(),
        })),
        defaulterList: defaulters,
      },
    });
  }

  // Principal / Teacher / Default Dashboard
  const [
    totalStudents,
    activeStudents,
    classes,
    obligations,
    recentPayments,
    recentImports,
  ] = await Promise.all([
    prisma.student.count({ where: { tenantId, isDeleted: false, status: { notIn: ["DELETED", "ARCHIVED"] } } }),
    prisma.student.count({ where: { tenantId, status: "ACTIVE", isDeleted: false } }),
    prisma.class.findMany({
      where: { tenantId },
      orderBy: { displayOrder: "asc" },
      include: {
        sections: true,
        _count: {
          select: {
            enrollments: sessionId ? { where: { sessionId } } : true,
          },
        },
      },
    }),
    prisma.studentFeeObligation.findMany({
      where: {
        tenantId,
        ...(sessionId && { sessionId }),
      },
    }),
    prisma.payment.findMany({
      where: { tenantId },
      orderBy: { paidAt: "desc" },
      take: 6,
      include: {
        student: {
          include: {
            enrollments: {
              where: sessionId ? { sessionId } : undefined,
              include: { class: true },
              take: 1,
            },
          },
        },
      },
    }),
    prisma.importBatch.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ]);

  const totalExpected = obligations.reduce((sum, o) => sum + o.netPayable, 0);
  const totalCollected = obligations.reduce((sum, o) => sum + o.paidAmount, 0);
  const totalPending = obligations.reduce((sum, o) => sum + o.balanceAmount, 0);
  const collectionRate = totalExpected > 0 ? (totalCollected / totalExpected) * 100 : 0;

  const totalSections = classes.reduce((sum, c) => sum + c.sections.length, 0);

  const classWiseStudents = classes.map((c) => ({
    classId: c.id,
    className: c.name,
    studentCount: c._count.enrollments,
  }));

  return NextResponse.json({
    success: true,
    role: "PRINCIPAL",
    tenant: currentTenant,
    staff: staffMembers,
    stats: {
      totalStudents,
      activeStudents,
      totalClasses: classes.length,
      totalSections,
      currentSession: activeSession ? { id: activeSession.id, name: activeSession.name } : null,
      financials: {
        totalExpected,
        totalCollected,
        totalPending,
        collectionRate: Math.round(collectionRate * 10) / 10,
      },
      classWiseStudents,
      recentTransactions: recentPayments.map((p) => ({
        id: p.id,
        receiptNumber: p.receiptNumber,
        studentName: p.student.name,
        className: p.student.enrollments[0]?.class.name || "N/A",
        amount: p.amount,
        paymentMethod: p.paymentMethod,
        paidAt: p.paidAt.toISOString(),
      })),
      recentImports: recentImports.map((ib) => ({
        id: ib.id,
        fileName: ib.fileName,
        totalRows: ib.totalRows,
        successfulRows: ib.successfulRows,
        failedRows: ib.failedRows,
        createdAt: ib.createdAt.toISOString(),
      })),
    },
  });
}
