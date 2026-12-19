import * as nodemailer from "nodemailer";
import { getSmtpConfig, type SmtpConfig } from "../../config/env.js";

const CODE_EXPIRY_MINUTES = 10;

export type VerificationEmailDelivery = {
  delivered: boolean;
  provider: "console" | "smtp";
  messageId?: string;
};

function buildVerificationEmailText(code: string): string {
  return [
    "PaySplit email verification",
    "",
    `Your verification code is: ${code}`,
    "",
    `This code expires in ${CODE_EXPIRY_MINUTES} minutes.`,
    "Do not share this code with anyone. PaySplit will never ask you for it.",
  ].join("\n");
}

function buildVerificationEmailHtml(code: string): string {
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f6f7fb;font-family:Arial,Helvetica,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e5e7eb;">
      <tr>
        <td style="padding:32px;">
          <p style="margin:0 0 16px;font-size:14px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#0f766e;">PaySplit</p>
          <h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:#111827;">Verify your email address</h1>
          <p style="margin:0 0 20px;font-size:16px;line-height:1.6;color:#374151;">Use this six-digit code to verify your PaySplit account.</p>
          <p style="margin:0 0 20px;padding:20px;border-radius:10px;background:#f3f4f6;text-align:center;font-size:32px;line-height:1;letter-spacing:0.3em;font-weight:700;color:#111827;">${code}</p>
          <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#4b5563;">This code expires in <strong>${CODE_EXPIRY_MINUTES} minutes</strong>.</p>
          <p style="margin:0;font-size:14px;line-height:1.6;color:#b45309;"><strong>Do not share this code.</strong> PaySplit support will never ask you for your verification code.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function sanitizeErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[redacted-email]");
  }

  return "Unknown email delivery error.";
}

async function sendWithSmtp(smtp: SmtpConfig, to: string, code: string): Promise<VerificationEmailDelivery> {
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  const mailOptions = {
    from: smtp.from,
    to: [to],
    subject: "Your PaySplit verification code",
    text: buildVerificationEmailText(code),
    html: buildVerificationEmailHtml(code),
  };

  const info = await transporter.sendMail(mailOptions);

  const result: VerificationEmailDelivery = {
    delivered: true,
    provider: "smtp",
  };

  if (info?.messageId) {
    result.messageId = info.messageId;
  }

  return result;
}

/**
 * Delivers a verification code via the ZeptoMail SMTP transport.
 *
 * Development: sends via SMTP when configured and also logs the code to the
 * console (clearly labeled). If SMTP is not configured in development, the
 * console log is used as the local delivery fallback.
 *
 * Production: sends via SMTP only. Never logs the code.
 */
export async function sendVerificationEmail(to: string, code: string): Promise<VerificationEmailDelivery> {
  const isProduction = process.env.NODE_ENV === "production";
  const smtp = getSmtpConfig();

  if (!smtp) {
    if (isProduction) {
      throw new Error(
        "SMTP configuration is missing. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM.",
      );
    }

    console.log(`[email-verification][DEVELOPMENT ONLY] Verification code for ${to}: ${code}`);
    return { delivered: true, provider: "console" };
  }

  try {
    const result = await sendWithSmtp(smtp, to, code);

    if (!isProduction) {
      console.log(`[email-verification][DEVELOPMENT ONLY] Verification code for ${to}: ${code}`);
    }

    return result;
  } catch (error: unknown) {
    // Never log the verification code on failures.
    console.error("[email-verification] Failed to deliver verification code:", sanitizeErrorMessage(error));
    throw new Error("Verification email could not be delivered.");
  }
}
