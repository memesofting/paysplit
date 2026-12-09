import { z } from "zod";

const SESSION_EVENT_TYPES = new Set(["status.updated", "data.updated"]);

/**
 * /api/kyc/start takes no user identifier from the client. Rejecting unknown
 * fields prevents callers from attempting to select another user.
 */
export const startKycSchema = z.object({}).strict();

export const diditWebhookSchema = z
  .object({
    event_id: z.string().uuid(),
    webhook_type: z.string().min(1).max(100),
    created_at: z.number().int().nonnegative(),
    timestamp: z.number().int().nonnegative().optional(),
    session_id: z.string().uuid().optional(),
    status: z.string().min(1).max(100).optional(),
    vendor_data: z.string().min(1).max(200).optional(),
    environment: z.string().max(100).optional(),
  })
  .superRefine((value, context) => {
    if (!SESSION_EVENT_TYPES.has(value.webhook_type)) {
      return;
    }

    if (!value.session_id) {
      context.addIssue({
        code: "custom",
        message: "session_id is required for this webhook type.",
        path: ["session_id"],
      });
    }

    if (!value.status) {
      context.addIssue({
        code: "custom",
        message: "status is required for this webhook type.",
        path: ["status"],
      });
    }
  });

export type DiditWebhookPayload = z.infer<typeof diditWebhookSchema>;
