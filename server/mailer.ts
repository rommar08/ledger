import nodemailer from 'nodemailer';

const SMTP_HOST = process.env.SMTP_HOST?.trim();
const SMTP_PORT = Number(process.env.SMTP_PORT) || 587;
const SMTP_USER = process.env.SMTP_USER?.trim();
const SMTP_PASS = process.env.SMTP_PASS?.trim();
const SMTP_FROM = process.env.SMTP_FROM?.trim() || SMTP_USER || 'no-reply@ledger.local';

export const isSmtpConfigured = Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);

const transporter = isSmtpConfigured
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    })
  : null;

export async function sendVerificationEmail(
  to: string,
  code: string,
  purpose: 'register' | 'reset'
): Promise<{ deliveredViaSmtp: boolean }> {
  const subject =
    purpose === 'register'
      ? 'Ledger — Verify your email address'
      : 'Ledger — Password reset verification code';

  const heading =
    purpose === 'register'
      ? 'Verify your email to finish creating your Ledger account.'
      : 'Use this code to reset your Ledger password.';

  const text = `${heading}\n\nVerification Code: ${code}\n\nThis code expires in 10 minutes. If you did not request this, you can ignore this email.`;
  const html = `
    <div style="font-family:Inter,-apple-system,sans-serif;background:#09090b;color:#f4f4f5;padding:32px;max-width:460px;margin:0 auto;border:1px solid #27272a;border-radius:8px;">
      <p style="font-size:14px;font-weight:600;margin:0 0 12px;">Ledger</p>
      <p style="font-size:13px;color:#a1a1aa;margin:0 0 20px;">${heading}</p>
      <div style="font-family:monospace;font-size:28px;font-weight:600;letter-spacing:6px;padding:14px 18px;background:#111113;border:1px solid #27272a;border-radius:6px;text-align:center;color:#fafafa;">
        ${code}
      </div>
      <p style="font-size:11px;color:#71717a;margin:20px 0 0;">Expires in 10 minutes. If you did not request this, ignore this message.</p>
    </div>
  `;

  if (transporter) {
    await transporter.sendMail({
      from: SMTP_FROM,
      to,
      subject,
      text,
      html,
    });
    return { deliveredViaSmtp: true };
  }

  console.log(`[Ledger Verification] (${purpose}) ${to} -> CODE: ${code}`);
  return { deliveredViaSmtp: false };
}
