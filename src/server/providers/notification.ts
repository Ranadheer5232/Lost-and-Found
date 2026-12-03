import { EventEmitter } from "events";
import nodemailer from "nodemailer";
import { getEnv } from "@/lib/env";
import { NotificationModel } from "@/server/models";
import type { NotificationType } from "@/lib/constants";
import { logger } from "@/lib/logger";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** Dev-only preview metadata; never logged in production */
  devPreviewUrl?: string;
  devOtpPreview?: string;
}

export interface NotificationPayload {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  /** Optional ephemeral text emitted over live SSE only, never persisted in MongoDB */
  sseBody?: string;
  link?: string;
  email?: Omit<EmailMessage, "to"> & { to: string };
}

export interface NotificationProvider {
  notify(payload: NotificationPayload): Promise<void>;
  sendEmail(message: EmailMessage): Promise<void>;
}

export interface DevMailRecord {
  to: string;
  subject: string;
  text: string;
  etherealPreviewUrl?: string;
  createdAt: string;
}

// Global SSE bus for real-time in-app notifications & public board updates
declare global {
  // eslint-disable-next-line no-var
  var __notificationBus: EventEmitter | undefined;
  // eslint-disable-next-line no-var
  var __devMailOutbox: DevMailRecord[] | undefined;
}
export const notificationBus: EventEmitter =
  globalThis.__notificationBus ?? new EventEmitter();
notificationBus.setMaxListeners(500);
globalThis.__notificationBus = notificationBus;

const devMailOutbox: DevMailRecord[] = globalThis.__devMailOutbox ?? [];
globalThis.__devMailOutbox = devMailOutbox;

export function getDevMailOutbox(): DevMailRecord[] {
  if (process.env.NODE_ENV === "production") return [];
  return [...devMailOutbox];
}

export function emitBoardUpdate(payload: {
  itemId: string;
  type: string;
  status: string;
  action: "CREATED" | "UPDATED";
}): void {
  notificationBus.emit("board:update", {
    ...payload,
    timestamp: new Date().toISOString(),
  });
}

let cachedTransporter: nodemailer.Transporter | null = null;
let cachedEtherealTried = false;

async function getMailTransporter(): Promise<{
  transporter: nodemailer.Transporter;
  from: string;
  isEthereal: boolean;
} | null> {
  const env = getEnv();
  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    if (!cachedTransporter) {
      cachedTransporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      });
    }
    return {
      transporter: cachedTransporter,
      from: env.SMTP_FROM || env.SMTP_USER,
      isEthereal: false,
    };
  }

  // In non-production dev without SMTP configured, try Ethereal test SMTP once
  if (process.env.NODE_ENV === "development" && !cachedEtherealTried) {
    cachedEtherealTried = true;
    try {
      const testAcct = await nodemailer.createTestAccount();
      cachedTransporter = nodemailer.createTransport({
        host: testAcct.smtp.host,
        port: testAcct.smtp.port,
        secure: testAcct.smtp.secure,
        auth: { user: testAcct.user, pass: testAcct.pass },
      });
      return {
        transporter: cachedTransporter,
        from: env.SMTP_FROM || testAcct.user,
        isEthereal: true,
      };
    } catch {
      return null;
    }
  }

  if (cachedTransporter) {
    return {
      transporter: cachedTransporter,
      from: env.SMTP_FROM || "no-reply@lpu.in",
      isEthereal: true,
    };
  }
  return null;
}

class DefaultNotificationProvider implements NotificationProvider {
  async sendEmail(message: EmailMessage): Promise<void> {
    if (process.env.NODE_ENV !== "test") {
      try {
        const mail = await getMailTransporter();
        if (mail) {
          const info = await mail.transporter.sendMail({
            from: mail.from,
            to: message.to,
            subject: message.subject,
            text: message.text,
          });
          const etherealUrl = mail.isEthereal ? nodemailer.getTestMessageUrl(info) || undefined : undefined;
          if (process.env.NODE_ENV === "development") {
            devMailOutbox.unshift({
              to: message.to,
              subject: message.subject,
              text: message.text,
              etherealPreviewUrl: etherealUrl,
              createdAt: new Date().toISOString(),
            });
            if (devMailOutbox.length > 20) devMailOutbox.pop();
            logger.info(
              { emailTo: message.to, subject: message.subject, etherealUrl },
              mail.isEthereal ? "[DEV ETHEREAL EMAIL] Dispatched" : "[SMTP EMAIL] Dispatched",
            );
          } else {
            logger.info({ emailTo: message.to, subject: message.subject }, "SMTP email dispatched");
          }
          return;
        }
      } catch (err) {
        logger.warn({ err, emailTo: message.to }, "SMTP delivery failed, falling back to dev stub");
      }
    }

    if (process.env.NODE_ENV === "development") {
      devMailOutbox.unshift({
        to: message.to,
        subject: message.subject,
        text: message.text,
        createdAt: new Date().toISOString(),
      });
      if (devMailOutbox.length > 20) devMailOutbox.pop();
      logger.info(
        {
          emailTo: message.to,
          subject: message.subject,
          devPreviewUrl: message.devPreviewUrl,
          devOtpPreview: message.devOtpPreview,
        },
        "[DEV EMAIL STUB] Dispatched email",
      );
    } else {
      logger.info(
        { emailTo: message.to, subject: message.subject },
        "Email notification dispatched",
      );
    }
  }

  async notify(payload: NotificationPayload): Promise<void> {
    const doc = await NotificationModel.create({
      userId: payload.userId,
      type: payload.type,
      title: payload.title,
      body: payload.body,
      link: payload.link,
    });

    notificationBus.emit(`user:${payload.userId}`, {
      id: doc._id.toString(),
      type: doc.type,
      title: doc.title,
      body: payload.sseBody ?? doc.body,
      link: doc.link,
      createdAt: doc.createdAt,
    });

    if (payload.email) {
      await this.sendEmail(payload.email);
    }
  }
}

let customProvider: NotificationProvider | null = null;

export function setNotificationProvider(provider: NotificationProvider | null): void {
  customProvider = provider;
}

export function getNotificationProvider(): NotificationProvider {
  return customProvider ?? new DefaultNotificationProvider();
}
