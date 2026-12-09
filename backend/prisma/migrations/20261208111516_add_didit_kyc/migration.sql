-- CreateEnum
CREATE TYPE "WebhookProvider" AS ENUM ('PAYSTACK', 'MONNIFY', 'DIDIT');

-- AlterEnum
ALTER TYPE "KYCProvider" ADD VALUE 'DIDIT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "KYCVerificationStatus" ADD VALUE 'IN_REVIEW';
ALTER TYPE "KYCVerificationStatus" ADD VALUE 'REJECTED';
ALTER TYPE "KYCVerificationStatus" ADD VALUE 'EXPIRED';

-- AlterEnum
ALTER TYPE "KYCVerificationType" ADD VALUE 'IDENTITY';

-- AlterTable
ALTER TABLE "KYCVerification" ADD COLUMN     "lastProviderEventAt" TIMESTAMP(3),
ADD COLUMN     "providerStatus" TEXT,
ADD COLUMN     "verificationUrl" TEXT;

-- AlterTable
ALTER TABLE "WebhookEvent" ALTER COLUMN "provider" DROP DEFAULT;
ALTER TABLE "WebhookEvent"
ALTER COLUMN "provider" TYPE "WebhookProvider"
USING ("provider"::text::"WebhookProvider");
ALTER TABLE "WebhookEvent" ALTER COLUMN "provider" SET DEFAULT 'PAYSTACK';

-- CreateIndex
CREATE UNIQUE INDEX "WebhookEvent_provider_providerEventId_key" ON "WebhookEvent"("provider", "providerEventId");
