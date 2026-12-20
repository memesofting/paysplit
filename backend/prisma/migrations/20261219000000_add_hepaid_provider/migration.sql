-- Add HEPAID to PaymentProvider enum
ALTER TYPE "PaymentProvider" ADD VALUE IF NOT EXISTS 'HEPAID';

-- Add HEPAID to WebhookProvider enum
ALTER TYPE "WebhookProvider" ADD VALUE IF NOT EXISTS 'HEPAID';
