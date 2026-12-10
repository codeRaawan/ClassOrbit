export type UserRole =
  | "SUPER_ADMIN"
  | "PRINCIPAL"
  | "ACCOUNTANT"
  | "TEACHER"
  | "STUDENT";

export interface AuthUser {
  userId: string;
  tenantId: string | null;
  email: string;
  name: string;
  role: UserRole;
  phone?: string | null;
  avatarUrl?: string | null;
  tenantName?: string;
  tenantCode?: string;
  currencySymbol?: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  activationStatus?: string;
}

export interface StudentListItem {
  id: string;
  admissionNumber: string;
  admissionDate: string;
  name: string;
  fatherName: string;
  motherName?: string | null;
  dob?: string | null;
  gender?: string | null;
  mobile: string;
  address: string;
  commuteMethod?: string;
  transportStop?: string | null;
  transportFee?: number | null;
  avatarUrl?: string | null;
  status: "ACTIVE" | "ARCHIVED" | "ALUMNI";
  enrollment?: {
    id: string;
    sessionId: string;
    sessionName: string;
    classId: string;
    className: string;
    sectionId: string;
    sectionName: string;
    rollNumber?: string | null;
    status: string;
  } | null;
  feeSummary?: {
    totalObligation: number;
    paidAmount: number;
    balanceAmount: number;
    status: "UNPAID" | "PARTIAL" | "PAID" | "OVERDUE";
  };
}

export interface ExcelImportRow {
  studentName: string;
  fatherName: string;
  mobile: string;
  address: string;
  className: string;
  sectionName: string;
  sessionName?: string;
  admissionNumber?: string;
  motherName?: string;
  dob?: string;
  gender?: string;
  rollNumber?: string;
  commuteMethod?: string;
  transportStop?: string;
  // Validation status
  isValid?: boolean;
  errors?: string[];
  rowIdx?: number;
}

export interface FeeCategoryDTO {
  id: string;
  name: string;
  description?: string | null;
}

export interface FeeStructureItemDTO {
  id?: string;
  categoryId: string;
  categoryName?: string;
  amount: number;
  frequency: "ONE_TIME" | "MONTHLY" | "QUARTERLY" | "ANNUAL";
}

export interface FeeStructureDTO {
  id: string;
  name: string;
  sessionId: string;
  sessionName?: string;
  classId: string;
  className?: string;
  totalAmount: number;
  dueDay: number;
  items: FeeStructureItemDTO[];
}

export interface PaymentReceiptDTO {
  id: string;
  receiptNumber: string;
  paidAt: string;
  amount: number;
  paymentMethod: "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE";
  transactionRef?: string | null;
  notes?: string | null;
  student: {
    id: string;
    admissionNumber: string;
    name: string;
    fatherName: string;
    mobile: string;
    address: string;
    className: string;
    sectionName: string;
    rollNumber?: string | null;
  };
  tenant: {
    name: string;
    code: string;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    currencySymbol: string;
    logoUrl?: string | null;
  };
  allocations: {
    obligationId: string;
    structureName: string;
    allocatedAmount: number;
    remainingBalance: number;
  }[];
  collectedBy: {
    name: string;
    role: string;
  };
}

export interface PrincipalDashboardStats {
  totalStudents: number;
  activeStudents: number;
  totalClasses: number;
  totalSections: number;
  currentSession: {
    id: string;
    name: string;
  } | null;
  financials: {
    totalExpected: number;
    totalCollected: number;
    totalPending: number;
    collectionRate: number;
  };
  classWiseStudents: {
    classId: string;
    className: string;
    studentCount: number;
  }[];
  recentTransactions: {
    id: string;
    receiptNumber: string;
    studentName: string;
    className: string;
    amount: number;
    paymentMethod: string;
    paidAt: string;
  }[];
  recentImports: {
    id: string;
    fileName: string;
    totalRows: number;
    successfulRows: number;
    failedRows: number;
    createdAt: string;
  }[];
}

export interface AccountantDashboardStats {
  todayCollection: number;
  monthlyCollection: number;
  totalOutstanding: number;
  defaultersCount: number;
  recentPayments: {
    id: string;
    receiptNumber: string;
    studentName: string;
    className: string;
    amount: number;
    paymentMethod: string;
    paidAt: string;
  }[];
  defaulterList: {
    studentId: string;
    admissionNumber: string;
    studentName: string;
    fatherName: string;
    mobile: string;
    className: string;
    sectionName: string;
    balanceAmount: number;
    status: string;
  }[];
}

export interface StudentDashboardData {
  student: {
    id: string;
    admissionNumber: string;
    name: string;
    fatherName: string;
    motherName?: string | null;
    mobile: string;
    dob?: string | null;
    address: string;
    gender?: string | null;
  };
  session: {
    id: string;
    name: string;
  };
  classInfo: {
    className: string;
    sectionName: string;
    rollNumber?: string | null;
  };
  feeSummary: {
    baseAmount: number;
    discountAmount: number;
    netPayable: number;
    paidAmount: number;
    balanceAmount: number;
    status: string;
  };
  payments: {
    id: string;
    receiptNumber: string;
    amount: number;
    paymentMethod: string;
    paidAt: string;
    transactionRef?: string | null;
  }[];
}
