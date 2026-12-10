import { PrismaClient } from "@prisma/client";
import fs from "fs";

const customDb = "C:/Users/itsra/Downloads/TPS/classorbit.db";
if (fs.existsSync(customDb)) {
  const p = new PrismaClient({ datasources: { db: { url: `file:${customDb}` } } });
  async function sync() {
    await p.$executeRawUnsafe(`ALTER TABLE Student ADD COLUMN commuteMethod TEXT DEFAULT 'SELF'`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE Student ADD COLUMN transportStop TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE Student ADD COLUMN transportFee REAL DEFAULT 0.0`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE Payment ADD COLUMN feeMonth TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN feeMonth TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN transportAmount REAL DEFAULT 0.0`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN itemsJson TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN structureVersionId TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN obligationType TEXT DEFAULT 'REGULAR'`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN chargeTitle TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN chargeType TEXT DEFAULT 'ONE_TIME'`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN categoryId TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN referenceNumber TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN dueDate DATETIME`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN notes TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN campaignId TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN isCancelled INTEGER DEFAULT 0`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN cancelledAt DATETIME`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN cancellationReason TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE StudentFeeObligation ADD COLUMN cancelledByUserId TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`ALTER TABLE FeeStructureItem ADD COLUMN versionId TEXT`).catch(() => {});
    await p.$executeRawUnsafe(`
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
    await p.$executeRawUnsafe(`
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
    await p.$executeRawUnsafe(`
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
    await p.$executeRawUnsafe(`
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
    await p.$executeRawUnsafe(`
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
    console.log("Custom TPS classorbit.db columns synced successfully!");
    process.exit(0);
  }
  sync();
} else {
  console.log("No custom db at path.");
}
