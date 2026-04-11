import nodemailer from "nodemailer";
import { logger } from "./logger";

export async function sendWelcomeEmail(toEmail: string, name: string): Promise<void> {
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = parseInt(process.env.SMTP_PORT || "587", 10);
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const fromEmail = process.env.SMTP_FROM || "noreply@netpathai.com";

  if (!smtpHost || !smtpUser || !smtpPass) {
    logger.info({ email: toEmail }, "SMTP not configured — skipping welcome email");
    return;
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  try {
    await transporter.sendMail({
      from: fromEmail,
      to: toEmail,
      subject: "Welcome to NetPath AI!",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0a0e1a; color: #e2e8f0; padding: 40px; border-radius: 12px;">
          <h1 style="color: #06b6d4; margin-bottom: 8px;">Welcome to NetPath AI</h1>
          <p style="color: #94a3b8; margin-bottom: 24px;">Your algorithm visualization journey starts here</p>
          <p>Hi <strong>${name}</strong>,</p>
          <p>Thank you for supporting NetPath AI! You now have access to 15+ search and pathfinding algorithms including A*, Dijkstra, Genetic Algorithms, Simulated Annealing, and more.</p>
          <p>Create graphs, run algorithms, and watch them come to life step by step.</p>
          <p style="margin-top: 32px; color: #64748b; font-size: 14px;">The NetPath AI Team</p>
        </div>
      `,
    });
    logger.info({ email: toEmail }, "Welcome email sent");
  } catch (err) {
    logger.warn({ err, email: toEmail }, "Failed to send welcome email");
  }
}
