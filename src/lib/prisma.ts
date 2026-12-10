import { PrismaClient } from "@prisma/client";
import { getAppConfig } from "./licensing";

declare global {
  // eslint-disable-next-line no-var
  var prisma: PrismaClient | undefined;
}

function resolveDatabaseUrl(): string {
  try {
    const config = getAppConfig();
    if (config?.databaseFile) {
      return `file:${config.databaseFile}`;
    }
  } catch {
    // fallback to env
  }
  return process.env.DATABASE_URL || "file:./dev.db";
}

export const prisma =
  global.prisma ||
  new PrismaClient({
    datasources: {
      db: {
        url: resolveDatabaseUrl(),
      },
    },
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

// Self-healing schema sync for custom school database locations
let isSynced = false;
export async function ensureCustomDbSync() {
  if (isSynced) return;
  isSynced = true;
  try {
    const studentCols = (await prisma.$queryRawUnsafe<any[]>(`PRAGMA table_info(Student)`).catch(() => [])) || [];
    const studentColNames = new Set(studentCols.map((c: any) => c.name));

    if (!studentColNames.has("commuteMethod")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE Student ADD COLUMN commuteMethod TEXT DEFAULT 'SELF'`).catch(() => {});
    }
    if (!studentColNames.has("transportStop")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE Student ADD COLUMN transportStop TEXT`).catch(() => {});
    }
    if (!studentColNames.has("transportFee")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE Student ADD COLUMN transportFee REAL DEFAULT 0.0`).catch(() => {});
    }

    const paymentCols = (await prisma.$queryRawUnsafe<any[]>(`PRAGMA table_info(Payment)`).catch(() => [])) || [];
    const paymentColNames = new Set(paymentCols.map((c: any) => c.name));
    if (!paymentColNames.has("feeMonth")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE Payment ADD COLUMN feeMonth TEXT`).catch(() => {});
    }

    const obCols = (await prisma.$queryRawUnsafe<any[]>(`PRAGMA table_info(StudentFeeObligation)`).catch(() => [])) || [];
    const obColNames = new Set(obCols.map((c: any) => c.name));
    if (!obColNames.has("feeMonth")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN feeMonth TEXT`).catch(() => {});
    }
    if (!obColNames.has("transportAmount")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN transportAmount REAL DEFAULT 0.0`).catch(() => {});
    }
    if (!obColNames.has("itemsJson")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN itemsJson TEXT`).catch(() => {});
    }
    if (!obColNames.has("structureVersionId")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN structureVersionId TEXT`).catch(() => {});
    }
    if (!obColNames.has("obligationType")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN obligationType TEXT DEFAULT 'REGULAR'`).catch(() => {});
    }
    if (!obColNames.has("chargeTitle")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN chargeTitle TEXT`).catch(() => {});
    }
    if (!obColNames.has("chargeType")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN chargeType TEXT DEFAULT 'ONE_TIME'`).catch(() => {});
    }
    if (!obColNames.has("categoryId")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN categoryId TEXT`).catch(() => {});
    }
    if (!obColNames.has("referenceNumber")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN referenceNumber TEXT`).catch(() => {});
    }
    if (!obColNames.has("dueDate")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN dueDate DATETIME`).catch(() => {});
    }
    if (!obColNames.has("notes")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN notes TEXT`).catch(() => {});
    }
    if (!obColNames.has("campaignId")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN campaignId TEXT`).catch(() => {});
    }
    if (!obColNames.has("isCancelled")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN isCancelled INTEGER DEFAULT 0`).catch(() => {});
    }
    if (!obColNames.has("cancelledAt")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN cancelledAt DATETIME`).catch(() => {});
    }
    if (!obColNames.has("cancellationReason")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN cancellationReason TEXT`).catch(() => {});
    }
    if (!obColNames.has("cancelledByUserId")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN cancelledByUserId TEXT`).catch(() => {});
    }

    const itemCols = (await prisma.$queryRawUnsafe<any[]>(`PRAGMA table_info(FeeStructureItem)`).catch(() => [])) || [];
    const itemColNames = new Set(itemCols.map((c: any) => c.name));
    if (!itemColNames.has("versionId")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE FeeStructureItem ADD COLUMN versionId TEXT`).catch(() => {});
    }

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS FeeStructureVersion (
        id TEXT PRIMARY KEY,
        tenantId TEXT NOT NULL,
        structureId TEXT NOT NULL,
        versionNumber INTEGER DEFAULT 1,
        status TEXT DEFAULT 'ACTIVE',
        effectiveFrom DATETIME DEFAULT CURRENT_TIMESTAMP,
        effectiveTo DATETIME,
        totalAmount REAL DEFAULT 0.0,
        changeReason TEXT,
        createdByUserId TEXT,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenantId) REFERENCES Tenant(id) ON DELETE CASCADE,
        FOREIGN KEY (structureId) REFERENCES FeeStructure(id) ON DELETE CASCADE,
        FOREIGN KEY (createdByUserId) REFERENCES User(id) ON DELETE SET NULL
      )
    `).catch(() => {});

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS StudentFeeOverride (
        id TEXT PRIMARY KEY,
        tenantId TEXT NOT NULL,
        studentId TEXT NOT NULL,
        sessionId TEXT NOT NULL,
        categoryId TEXT NOT NULL,
        overrideType TEXT DEFAULT 'CUSTOM_AMOUNT',
        amount REAL DEFAULT 0.0,
        frequency TEXT DEFAULT 'MONTHLY',
        effectiveFrom DATETIME DEFAULT CURRENT_TIMESTAMP,
        effectiveTo DATETIME,
        reason TEXT,
        isActive INTEGER DEFAULT 1,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenantId) REFERENCES Tenant(id) ON DELETE CASCADE,
        FOREIGN KEY (studentId) REFERENCES Student(id) ON DELETE CASCADE,
        FOREIGN KEY (sessionId) REFERENCES AcademicSession(id) ON DELETE CASCADE,
        FOREIGN KEY (categoryId) REFERENCES FeeCategory(id) ON DELETE CASCADE
      )
    `).catch(() => {});
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS StudentCredit (
        id TEXT PRIMARY KEY,
        tenantId TEXT NOT NULL,
        studentId TEXT NOT NULL,
        paymentId TEXT,
        amount REAL NOT NULL,
        utilizedAmount REAL DEFAULT 0.0,
        balanceAmount REAL NOT NULL,
        status TEXT DEFAULT 'ACTIVE',
        description TEXT,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenantId) REFERENCES Tenant(id) ON DELETE CASCADE,
        FOREIGN KEY (studentId) REFERENCES Student(id) ON DELETE CASCADE,
        FOREIGN KEY (paymentId) REFERENCES Payment(id) ON DELETE SET NULL
      )
    `).catch(() => {});
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS CreditAllocation (
        id TEXT PRIMARY KEY,
        creditId TEXT NOT NULL,
        obligationId TEXT NOT NULL,
        allocatedAmount REAL NOT NULL,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (creditId) REFERENCES StudentCredit(id) ON DELETE CASCADE,
        FOREIGN KEY (obligationId) REFERENCES StudentFeeObligation(id) ON DELETE CASCADE
      )
    `).catch(() => {});

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS BulkFeeAdjustment (
        id TEXT PRIMARY KEY,
        tenantId TEXT NOT NULL,
        sessionId TEXT NOT NULL,
        classId TEXT,
        sectionId TEXT,
        title TEXT NOT NULL,
        categoryId TEXT,
        amount REAL NOT NULL,
        chargeType TEXT DEFAULT 'ONE_TIME',
        feeMonth TEXT,
        dueDate DATETIME,
        description TEXT,
        referenceNumber TEXT,
        targetCount INTEGER DEFAULT 0,
        appliedCount INTEGER DEFAULT 0,
        skippedCount INTEGER DEFAULT 0,
        failedCount INTEGER DEFAULT 0,
        totalExpectedAmount REAL DEFAULT 0.0,
        resultsJson TEXT,
        createdByUserId TEXT,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenantId) REFERENCES Tenant(id) ON DELETE CASCADE,
        FOREIGN KEY (sessionId) REFERENCES AcademicSession(id) ON DELETE CASCADE,
        FOREIGN KEY (classId) REFERENCES Class(id) ON DELETE SET NULL,
        FOREIGN KEY (sectionId) REFERENCES Section(id) ON DELETE SET NULL,
        FOREIGN KEY (categoryId) REFERENCES FeeCategory(id) ON DELETE SET NULL,
        FOREIGN KEY (createdByUserId) REFERENCES User(id) ON DELETE SET NULL
      )
    `).catch(() => {});
  } catch (err) {
    console.error("Database auto-sync error:", err);
  }
}

// Trigger initial sync in background
ensureCustomDbSync();

if (process.env.NODE_ENV !== "production") {
  global.prisma = prisma;
}
