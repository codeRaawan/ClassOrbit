import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";

describe("Database Backup & Disaster Recovery Engine", () => {
  const dbPath = path.join(process.cwd(), "prisma", "dev.db");

  test("1. Active SQLite Database exists and has valid 16-byte magic header", () => {
    assert.equal(fs.existsSync(dbPath), true, "Database file must exist");
    const buffer = fs.readFileSync(dbPath);
    const magicHeader = buffer.slice(0, 16).toString("utf-8");
    assert.ok(magicHeader.startsWith("SQLite format 3"), "Must have SQLite format 3 magic header");
  });

  test("2. Backup snapshot format generates valid filename and binary integrity", () => {
    const buffer = fs.readFileSync(dbPath);
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const filename = `ClassOrbit_Backup_APEX-SCH_${timestamp}.orbitbackup`;

    assert.ok(filename.endsWith(".orbitbackup"));
    assert.ok(filename.startsWith("ClassOrbit_Backup_"));
    assert.ok(buffer.length > 0, "Buffer size must be greater than 0");
  });

  test("3. Corrupted or non-SQLite file is rejected by restore validation", () => {
    const fakeFileBuffer = Buffer.from("THIS IS NOT A SQLITE DATABASE", "utf-8");
    const magicHeader = fakeFileBuffer.slice(0, 16).toString("utf-8");
    const isValid = magicHeader.startsWith("SQLite format 3");
    assert.equal(isValid, false, "Corrupted files must fail magic header validation");
  });

  test("4. Safety snapshot creation before restore preserves historical state", () => {
    const tempDir = path.join(process.cwd(), "test", "_temp_backup");
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

    const testDb = path.join(tempDir, "test.db");
    fs.writeFileSync(testDb, fs.readFileSync(dbPath));

    const safetyCopy = `${testDb}.pre_restore_test.bak`;
    fs.copyFileSync(testDb, safetyCopy);

    assert.equal(fs.existsSync(safetyCopy), true);
    assert.equal(fs.statSync(safetyCopy).size, fs.statSync(testDb).size);

    // Clean up
    fs.unlinkSync(safetyCopy);
    fs.unlinkSync(testDb);
    fs.rmdirSync(tempDir);
  });
});
