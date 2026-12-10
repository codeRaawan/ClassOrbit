import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding ClassOrbit Database...");

  // Clean existing records if any
  await prisma.receipt.deleteMany();
  await prisma.paymentAllocation.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.studentFeeObligation.deleteMany();
  await prisma.feeStructureItem.deleteMany();
  await prisma.feeStructure.deleteMany();
  await prisma.feeCategory.deleteMany();
  await prisma.studentEnrollment.deleteMany();
  await prisma.student.deleteMany();
  await prisma.section.deleteMany();
  await prisma.class.deleteMany();
  await prisma.academicSession.deleteMany();
  await prisma.importBatch.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.subscription.deleteMany();
  await prisma.user.deleteMany();
  await prisma.tenant.deleteMany();

  // 1. Create Tenants
  const apexTenant = await prisma.tenant.create({
    data: {
      name: "Apex International School",
      code: "APEX-SCH",
      slug: "apex-international",
      logoUrl: "https://images.unsplash.com/photo-1580582932707-520aed937b7b?w=128&auto=format&fit=crop&q=80",
      address: "Plot 42, Knowledge Park III, Greater Noida, UP",
      phone: "+91 98765 43210",
      email: "contact@apexschool.com",
      currency: "INR",
      currencySymbol: "₹",
      subscriptionStatus: "ACTIVE",
      activationStatus: "ACTIVE",
      superAdminApproved: true,
      approvedAt: new Date(),
    },
  });

  const horizonTenant = await prisma.tenant.create({
    data: {
      name: "Horizon Coaching Institute",
      code: "HORIZON-COACH",
      slug: "horizon-coaching",
      logoUrl: "https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=128&auto=format&fit=crop&q=80",
      address: "14B, Commercial Plaza, Kalu Sarai, New Delhi",
      phone: "+91 99887 76655",
      email: "admin@horizoncoaching.com",
      currency: "INR",
      currencySymbol: "₹",
      subscriptionStatus: "ACTIVE",
      activationStatus: "ACTIVE",
      superAdminApproved: true,
      approvedAt: new Date(),
    },
  });

  console.log(" Created Tenants: Apex School & Horizon Coaching");

  // 2. Create Users with hashed passwords
  const principalPassword = await bcrypt.hash("Principal@1234", 10);
  const accountantPassword = await bcrypt.hash("Accountant@1234", 10);
  const teacherPassword = await bcrypt.hash("Teacher@1234", 10);
  const studentPassword = await bcrypt.hash("Student@1234", 10);

  // Note: Super Admin does NOT have an account in the local client database.
  // Super Admin manages approvals externally via Asymmetric Cryptographic Licensing.

  // Apex Users
  const apexPrincipal = await prisma.user.create({
    data: {
      tenantId: apexTenant.id,
      name: "Dr. Arvind Sen",
      email: "principal@apexschool.com",
      passwordHash: principalPassword,
      role: "PRINCIPAL",
      phone: "+91 98111 22334",
    },
  });

  const apexAccountant = await prisma.user.create({
    data: {
      tenantId: apexTenant.id,
      name: "Meera Krishnan",
      email: "accountant@apexschool.com",
      passwordHash: accountantPassword,
      role: "ACCOUNTANT",
      phone: "+91 98222 33445",
    },
  });

  const apexTeacher = await prisma.user.create({
    data: {
      tenantId: apexTenant.id,
      name: "Sanjay Singhal",
      email: "teacher@apexschool.com",
      passwordHash: teacherPassword,
      role: "TEACHER",
      phone: "+91 98333 44556",
    },
  });

  const apexStudentUser = await prisma.user.create({
    data: {
      tenantId: apexTenant.id,
      name: "Aarav Sharma",
      email: "student.aarav@apexschool.com",
      passwordHash: studentPassword,
      role: "STUDENT",
      phone: "+91 98765 43210",
    },
  });

  // Horizon Users (For testing cross-tenant isolation)
  await prisma.user.create({
    data: {
      tenantId: horizonTenant.id,
      name: "Prof. Rajesh Khurana",
      email: "director@horizoncoaching.com",
      passwordHash: principalPassword,
      role: "PRINCIPAL",
      phone: "+91 99888 11223",
    },
  });

  console.log(" Created Role-based Users (SuperAdmin, Principal, Accountant, Teacher, Student)");

  // 3. Academic Sessions for Apex
  const session2025_26 = await prisma.academicSession.create({
    data: {
      tenantId: apexTenant.id,
      name: "2025-2026",
      startDate: new Date("2025-04-01"),
      endDate: new Date("2026-03-31"),
      isCurrent: true,
      status: "ACTIVE",
    },
  });

  const session2026_27 = await prisma.academicSession.create({
    data: {
      tenantId: apexTenant.id,
      name: "2026-2027",
      startDate: new Date("2026-04-01"),
      endDate: new Date("2027-03-31"),
      isCurrent: false,
      status: "ACTIVE",
    },
  });

  // Horizon Session
  await prisma.academicSession.create({
    data: {
      tenantId: horizonTenant.id,
      name: "2025-2026",
      startDate: new Date("2025-04-01"),
      endDate: new Date("2026-03-31"),
      isCurrent: true,
      status: "ACTIVE",
    },
  });

  console.log(" Created Academic Sessions");

  // 4. Classes & Sections for Apex
  const class10 = await prisma.class.create({
    data: {
      tenantId: apexTenant.id,
      name: "Class 10",
      code: "C10",
      displayOrder: 1,
    },
  });

  const class9 = await prisma.class.create({
    data: {
      tenantId: apexTenant.id,
      name: "Class 9",
      code: "C9",
      displayOrder: 2,
    },
  });

  const class11 = await prisma.class.create({
    data: {
      tenantId: apexTenant.id,
      name: "Class 11 - Science",
      code: "C11-SCI",
      displayOrder: 3,
    },
  });

  const class12 = await prisma.class.create({
    data: {
      tenantId: apexTenant.id,
      name: "Class 12 - Science",
      code: "C12-SCI",
      displayOrder: 4,
    },
  });

  // Sections
  const sec10A = await prisma.section.create({
    data: {
      tenantId: apexTenant.id,
      classId: class10.id,
      name: "Section A",
      capacity: 40,
    },
  });

  const sec10B = await prisma.section.create({
    data: {
      tenantId: apexTenant.id,
      classId: class10.id,
      name: "Section B",
      capacity: 40,
    },
  });

  const sec9A = await prisma.section.create({
    data: {
      tenantId: apexTenant.id,
      classId: class9.id,
      name: "Section A",
      capacity: 40,
    },
  });

  const sec9B = await prisma.section.create({
    data: {
      tenantId: apexTenant.id,
      classId: class9.id,
      name: "Section B",
      capacity: 40,
    },
  });

  const sec11A = await prisma.section.create({
    data: {
      tenantId: apexTenant.id,
      classId: class11.id,
      name: "Section A",
      capacity: 35,
    },
  });

  const sec12A = await prisma.section.create({
    data: {
      tenantId: apexTenant.id,
      classId: class12.id,
      name: "Section A",
      capacity: 35,
    },
  });

  console.log(" Created Classes & Sections");

  // 5. Fee Categories
  const catTuition = await prisma.feeCategory.create({
    data: {
      tenantId: apexTenant.id,
      name: "Tuition Fee",
      description: "Core academic instruction and curriculum delivery",
    },
  });

  const catAnnual = await prisma.feeCategory.create({
    data: {
      tenantId: apexTenant.id,
      name: "Annual Amenities & Infrastructure",
      description: "Library, campus facilities and sports",
    },
  });

  const catLab = await prisma.feeCategory.create({
    data: {
      tenantId: apexTenant.id,
      name: "STEM & Science Laboratory",
      description: "High-tech robotics and chemistry labs",
    },
  });

  const catExam = await prisma.feeCategory.create({
    data: {
      tenantId: apexTenant.id,
      name: "Examination & Assessment",
      description: "Term papers, mock tests and evaluation",
    },
  });

  // 6. Fee Structures
  const structClass10 = await prisma.feeStructure.create({
    data: {
      tenantId: apexTenant.id,
      sessionId: session2025_26.id,
      classId: class10.id,
      name: "Class 10 Regular Fee 2025-26",
      totalAmount: 45000,
      dueDay: 10,
    },
  });

  await prisma.feeStructureItem.createMany({
    data: [
      { structureId: structClass10.id, categoryId: catTuition.id, amount: 30000, frequency: "ANNUAL" },
      { structureId: structClass10.id, categoryId: catAnnual.id, amount: 8000, frequency: "ANNUAL" },
      { structureId: structClass10.id, categoryId: catLab.id, amount: 4000, frequency: "ANNUAL" },
      { structureId: structClass10.id, categoryId: catExam.id, amount: 3000, frequency: "ANNUAL" },
    ],
  });

  const structClass9 = await prisma.feeStructure.create({
    data: {
      tenantId: apexTenant.id,
      sessionId: session2025_26.id,
      classId: class9.id,
      name: "Class 9 Regular Fee 2025-26",
      totalAmount: 40000,
      dueDay: 10,
    },
  });

  await prisma.feeStructureItem.createMany({
    data: [
      { structureId: structClass9.id, categoryId: catTuition.id, amount: 28000, frequency: "ANNUAL" },
      { structureId: structClass9.id, categoryId: catAnnual.id, amount: 6000, frequency: "ANNUAL" },
      { structureId: structClass9.id, categoryId: catLab.id, amount: 3000, frequency: "ANNUAL" },
      { structureId: structClass9.id, categoryId: catExam.id, amount: 3000, frequency: "ANNUAL" },
    ],
  });

  console.log(" Created Fee Categories & Class-wise Fee Structures");

  // 7. Students & Session Enrollments
  const studentsData = [
    {
      name: "Aarav Sharma",
      admissionNumber: "ADM-2025-001",
      fatherName: "Rajesh Sharma",
      motherName: "Sunita Sharma",
      mobile: "9876543210",
      address: "Flat 402, Sunshine Heights, Civil Lines",
      dob: new Date("2010-05-14"),
      gender: "MALE",
      classId: class10.id,
      sectionId: sec10A.id,
      rollNumber: "1001",
      userId: apexStudentUser.id,
      discount: 5000,
      concessionReason: "Merit Academic Scholarship",
      paid: 25000,
      paymentMethod: "UPI",
      txRef: "UPI/392819827391/apex",
    },
    {
      name: "Diya Patel",
      admissionNumber: "ADM-2025-002",
      fatherName: "Mukesh Patel",
      motherName: "Kavita Patel",
      mobile: "9823456789",
      address: "B-12 Greenwood Residency, Sector 4",
      dob: new Date("2010-08-22"),
      gender: "FEMALE",
      classId: class10.id,
      sectionId: sec10A.id,
      rollNumber: "1002",
      discount: 0,
      concessionReason: null,
      paid: 45000,
      paymentMethod: "BANK_TRANSFER",
      txRef: "NEFT-HDFC-99283719",
    },
    {
      name: "Rohan Verma",
      admissionNumber: "ADM-2025-003",
      fatherName: "Suresh Verma",
      motherName: "Anita Verma",
      mobile: "9911223344",
      address: "House 55, Model Town, Phase 2",
      dob: new Date("2010-03-09"),
      gender: "MALE",
      classId: class10.id,
      sectionId: sec10B.id,
      rollNumber: "1003",
      discount: 0,
      concessionReason: null,
      paid: 0,
      paymentMethod: null,
      txRef: null,
    },
    {
      name: "Ananya Singh",
      admissionNumber: "ADM-2025-004",
      fatherName: "Devendra Singh",
      motherName: "Rashmi Singh",
      mobile: "9845012345",
      address: "A-404, Maple Woods, Golf Course Road",
      dob: new Date("2011-01-19"),
      gender: "FEMALE",
      classId: class9.id,
      sectionId: sec9A.id,
      rollNumber: "9001",
      discount: 0,
      concessionReason: null,
      paid: 20000,
      paymentMethod: "CHEQUE",
      txRef: "CHQ-645321",
    },
    {
      name: "Kabir Mehta",
      admissionNumber: "ADM-2025-005",
      fatherName: "Naveen Mehta",
      motherName: "Pooja Mehta",
      mobile: "9711882233",
      address: "C-88, Shivalik Enclave, Near Metro",
      dob: new Date("2011-07-28"),
      gender: "MALE",
      classId: class9.id,
      sectionId: sec9B.id,
      rollNumber: "9002",
      discount: 0,
      concessionReason: null,
      paid: 40000,
      paymentMethod: "CASH",
      txRef: "CASH-REC-004",
    },
    {
      name: "Priya Nair",
      admissionNumber: "ADM-2025-006",
      fatherName: "Unnikrishnan Nair",
      motherName: "Geetha Nair",
      mobile: "9655443322",
      address: "Villa 19, Palm Grove Boulevard",
      dob: new Date("2009-11-05"),
      gender: "FEMALE",
      classId: class11.id,
      sectionId: sec11A.id,
      rollNumber: "1101",
      discount: 0,
      concessionReason: null,
      paid: 0,
      paymentMethod: null,
      txRef: null,
    },
    {
      name: "Aryan Gupta",
      admissionNumber: "ADM-2025-007",
      fatherName: "Sanjay Gupta",
      motherName: "Rekha Gupta",
      mobile: "9818273645",
      address: "Tower 3, Penthouse 18, Royal Park",
      dob: new Date("2008-04-12"),
      gender: "MALE",
      classId: class12.id,
      sectionId: sec12A.id,
      rollNumber: "1201",
      discount: 0,
      concessionReason: null,
      paid: 0,
      paymentMethod: null,
      txRef: null,
    },
    {
      name: "Sneha Roy",
      admissionNumber: "ADM-2025-008",
      fatherName: "Subhash Roy",
      motherName: "Moushumi Roy",
      mobile: "9830112233",
      address: "12/A Southern Avenue, Lake View",
      dob: new Date("2010-10-30"),
      gender: "FEMALE",
      classId: class10.id,
      sectionId: sec10B.id,
      rollNumber: "1004",
      discount: 0,
      concessionReason: null,
      paid: 15000,
      paymentMethod: "UPI",
      txRef: "UPI/882736192837",
    },
  ];

  let receiptSeq = 1;

  for (const item of studentsData) {
    // Permanent student record
    const student = await prisma.student.create({
      data: {
        tenantId: apexTenant.id,
        admissionNumber: item.admissionNumber,
        name: item.name,
        fatherName: item.fatherName,
        motherName: item.motherName,
        dob: item.dob,
        gender: item.gender,
        mobile: item.mobile,
        address: item.address,
        userId: item.userId || null,
        status: "ACTIVE",
      },
    });

    // Session Enrollment
    await prisma.studentEnrollment.create({
      data: {
        tenantId: apexTenant.id,
        studentId: student.id,
        sessionId: session2025_26.id,
        classId: item.classId,
        sectionId: item.sectionId,
        rollNumber: item.rollNumber,
        status: "ACTIVE",
      },
    });

    // Find structure for this class
    const structure =
      item.classId === class10.id
        ? structClass10
        : item.classId === class9.id
        ? structClass9
        : structClass10;

    const baseAmount = structure.totalAmount;
    const netPayable = baseAmount - (item.discount || 0);
    const paidAmount = item.paid || 0;
    const balanceAmount = netPayable - paidAmount;
    const status =
      balanceAmount <= 0
        ? "PAID"
        : paidAmount > 0
        ? "PARTIAL"
        : "UNPAID";

    // Fee Obligation
    const obligation = await prisma.studentFeeObligation.create({
      data: {
        tenantId: apexTenant.id,
        studentId: student.id,
        sessionId: session2025_26.id,
        structureId: structure.id,
        baseAmount,
        discountAmount: item.discount || 0,
        concessionReason: item.concessionReason || null,
        netPayable,
        paidAmount,
        balanceAmount,
        status,
      },
    });

    // If paid, create Payment, Allocation & Receipt
    if (paidAmount > 0 && item.paymentMethod) {
      const receiptNo = `RCP-2025-${String(receiptSeq++).padStart(4, "0")}`;

      const payment = await prisma.payment.create({
        data: {
          tenantId: apexTenant.id,
          studentId: student.id,
          sessionId: session2025_26.id,
          receiptNumber: receiptNo,
          amount: paidAmount,
          paymentMethod: item.paymentMethod,
          transactionRef: item.txRef,
          notes: "Session fee installment recorded",
          collectedByUserId: apexAccountant.id,
          paidAt: new Date(),
        },
      });

      await prisma.paymentAllocation.create({
        data: {
          paymentId: payment.id,
          obligationId: obligation.id,
          allocatedAmount: paidAmount,
        },
      });

      await prisma.receipt.create({
        data: {
          tenantId: apexTenant.id,
          paymentId: payment.id,
          receiptNumber: receiptNo,
          issuedBy: apexAccountant.name,
          metadataJson: JSON.stringify({
            studentName: student.name,
            admissionNumber: student.admissionNumber,
            className: item.classId === class10.id ? "Class 10" : "Class 9",
            feeStructure: structure.name,
            baseAmount,
            discount: item.discount || 0,
            paidAmount,
            remainingBalance: balanceAmount,
          }),
        },
      });
    }
  }

  // 8. Sample Import Batch
  await prisma.importBatch.create({
    data: {
      tenantId: apexTenant.id,
      fileName: "Class10_Admissions_Batch_2025.xlsx",
      totalRows: 8,
      successfulRows: 8,
      failedRows: 0,
      status: "COMPLETED",
      importedByUserId: apexPrincipal.id,
    },
  });

  // 9. Subscription
  await prisma.subscription.create({
    data: {
      tenantId: apexTenant.id,
      planName: "ENTERPRISE_UNLIMITED",
      status: "ACTIVE",
      expiresAt: new Date("2028-12-31"),
    },
  });

  console.log(" Seeded Enrolled Students, Fee Obligations, Payments and Receipts successfully!");
  console.log("----------------------------------------------------------------");
  console.log("🔐 Credentials for instant login:");
  console.log("   Principal:   principal@apexschool.com    | Principal@1234");
  console.log("   Accountant:  accountant@apexschool.com   | Accountant@1234");
  console.log("   Teacher:     teacher@apexschool.com      | Teacher@1234");
  console.log("   Student:     student.aarav@apexschool.com | Student@1234");
  console.log("   Super Admin: Managed externally via `node scripts/superadmin-license.mjs`");
  console.log("----------------------------------------------------------------");
}

main()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
