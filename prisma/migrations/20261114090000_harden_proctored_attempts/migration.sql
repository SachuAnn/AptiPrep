-- AlterTable
ALTER TABLE "ProctorEvent" ADD COLUMN "requestId" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Attempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "testId" TEXT,
    "category" TEXT NOT NULL DEFAULT 'Mixed',
    "score" REAL NOT NULL DEFAULT 0,
    "total" REAL NOT NULL DEFAULT 0,
    "correct" INTEGER NOT NULL DEFAULT 0,
    "wrong" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "timeTakenSec" INTEGER NOT NULL DEFAULT 0,
    "tabSwitches" INTEGER NOT NULL DEFAULT 0,
    "submissionKey" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" DATETIME,
    "submittedAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "questionOrder" TEXT,
    "violationCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Attempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Attempt_testId_fkey" FOREIGN KEY ("testId") REFERENCES "Test" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Attempt" ("category", "correct", "createdAt", "endsAt", "id", "questionOrder", "score", "skipped", "startedAt", "status", "submissionKey", "submittedAt", "tabSwitches", "testId", "timeTakenSec", "total", "userId", "violationCount", "wrong") SELECT "category", "correct", "createdAt", "endsAt", "id", "questionOrder", "score", "skipped", "startedAt", "status", "submissionKey", "submittedAt", "tabSwitches", "testId", "timeTakenSec", "total", "userId", "violationCount", "wrong" FROM "Attempt";
DROP TABLE "Attempt";
ALTER TABLE "new_Attempt" RENAME TO "Attempt";
CREATE UNIQUE INDEX "Attempt_submissionKey_key" ON "Attempt"("submissionKey");
CREATE INDEX "Attempt_userId_createdAt_idx" ON "Attempt"("userId", "createdAt");
CREATE INDEX "Attempt_userId_idx" ON "Attempt"("userId");
CREATE INDEX "Attempt_testId_idx" ON "Attempt"("testId");
CREATE INDEX "Attempt_status_endsAt_idx" ON "Attempt"("status", "endsAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "ProctorEvent_attemptId_requestId_key" ON "ProctorEvent"("attemptId", "requestId");
