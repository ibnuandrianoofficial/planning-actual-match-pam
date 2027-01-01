ALTER TABLE "User"
  ADD COLUMN "superAdmin" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "department" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "approved" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "authVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "recoveryHash" TEXT,
  ADD COLUMN "resetRequested" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "User_single_super_admin" ON "User" ("superAdmin") WHERE "superAdmin";
