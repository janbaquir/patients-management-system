-- Trigram matching for the search indexes below. Must come before the GIN indexes.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('admin', 'user');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'user',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "firstName" VARCHAR(100) NOT NULL,
    "lastName" VARCHAR(100) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "phoneNumber" VARCHAR(20) NOT NULL,
    "dob" DATE NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID NOT NULL,
    "updatedById" UUID NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "patients_email_key" ON "patients"("email");

-- CreateIndex
CREATE INDEX "patients_lastName_firstName_id_idx" ON "patients"("lastName", "firstName", "id");

-- CreateIndex
CREATE INDEX "patients_firstName_lastName_id_idx" ON "patients"("firstName", "lastName", "id");

-- CreateIndex
CREATE INDEX "patients_dob_id_idx" ON "patients"("dob", "id");

-- CreateIndex
CREATE INDEX "patients_createdAt_id_idx" ON "patients"("createdAt", "id");

-- CreateIndex
CREATE INDEX "patients_firstName_idx" ON "patients" USING GIN ("firstName" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "patients_lastName_idx" ON "patients" USING GIN ("lastName" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "patients_email_idx" ON "patients" USING GIN ("email" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "patients_phoneNumber_idx" ON "patients" USING GIN ("phoneNumber" gin_trgm_ops);

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK constraints (Prisma does not model them, so later migrations leave them alone).
-- CURRENT_DATE is not immutable, but the dob bound only loosens over time: a row that passed never fails later.
ALTER TABLE "patients"
  ADD CONSTRAINT patients_email_lowercase  CHECK (email = lower(email)),
  ADD CONSTRAINT patients_phone_e164       CHECK ("phoneNumber" ~ '^\+[1-9][0-9]{1,14}$'),
  ADD CONSTRAINT patients_dob_range        CHECK (dob >= DATE '1900-01-01' AND dob <= CURRENT_DATE + 1),
  ADD CONSTRAINT patients_names_not_blank  CHECK (btrim("firstName") <> '' AND btrim("lastName") <> ''),
  ADD CONSTRAINT patients_version_positive CHECK (version >= 1);
