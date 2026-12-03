import crypto from "crypto";
import { CustodyEventModel, ItemModel, type ICustodyEvent } from "@/server/models";
import type { CustodyEventType, UserRole } from "@/lib/constants";
import { canonicalJson } from "@/lib/utils";
import { NotFoundError } from "@/server/policies/errors";
import { invalidateBoardCache } from "@/server/providers/cache";
import { emitBoardUpdate } from "@/server/providers/notification";
import { recordAuditLog } from "./auditService";

export const GENESIS_HASH = "0".repeat(64);

export function computeCustodyEventHash(input: {
  itemId: string;
  sequence: number;
  eventType: CustodyEventType;
  actorId: string;
  actorRole: UserRole;
  locationId: string | null;
  locationLabel: string;
  notes: string;
  metadata: Record<string, unknown>;
  occurredAt: Date;
  prevHash: string;
}): string {
  const canonicalPayload = canonicalJson({
    itemId: input.itemId,
    sequence: input.sequence,
    eventType: input.eventType,
    actorId: input.actorId,
    actorRole: input.actorRole,
    locationId: input.locationId,
    locationLabel: input.locationLabel,
    notes: input.notes,
    metadata: input.metadata,
    occurredAt: input.occurredAt.toISOString(),
    prevHash: input.prevHash,
  });

  return crypto
    .createHash("sha256")
    .update(`${canonicalPayload}|${input.prevHash}`, "utf8")
    .digest("hex");
}

export interface AppendCustodyEventInput {
  itemId: string;
  eventType: CustodyEventType;
  actorId: string;
  actorRole: UserRole;
  locationId?: string | null;
  locationLabel: string;
  notes?: string;
  metadata?: Record<string, unknown>;
  occurredAt?: Date;
}

export const custodyService = {
  async appendEvent(input: AppendCustodyEventInput): Promise<ICustodyEvent> {
    const latest = await CustodyEventModel.findOne({ itemId: input.itemId })
      .sort({ sequence: -1 })
      .lean();

    const sequence = latest ? latest.sequence + 1 : 1;
    const prevHash = latest ? latest.hash : GENESIS_HASH;
    const occurredAt = input.occurredAt ?? new Date();
    const notes = input.notes ?? "";
    const metadata = input.metadata ?? {};
    const locationId = input.locationId ?? null;

    const hash = computeCustodyEventHash({
      itemId: input.itemId,
      sequence,
      eventType: input.eventType,
      actorId: input.actorId,
      actorRole: input.actorRole,
      locationId,
      locationLabel: input.locationLabel,
      notes,
      metadata,
      occurredAt,
      prevHash,
    });

    return CustodyEventModel.create({
      itemId: input.itemId,
      sequence,
      eventType: input.eventType,
      actorId: input.actorId,
      actorRole: input.actorRole,
      locationId,
      locationLabel: input.locationLabel,
      notes,
      metadata,
      occurredAt,
      prevHash,
      hash,
    });
  },

  async getTimeline(itemId: string) {
    const item = await ItemModel.findById(itemId).select("_id title type status").lean();
    if (!item) throw new NotFoundError("Item");

    const events = await CustodyEventModel.find({ itemId })
      .sort({ sequence: 1 })
      .populate("actorId", "name email role")
      .lean();

    const verification = await this.verifyChain(itemId);
    return { item, events, verification };
  },

  async verifyChain(itemId: string): Promise<{
    valid: boolean;
    eventCount: number;
    headHash: string;
    brokenAtSequence?: number;
    reason?: string;
  }> {
    const events = await CustodyEventModel.find({ itemId }).sort({ sequence: 1 }).lean();
    if (events.length === 0) {
      return { valid: true, eventCount: 0, headHash: GENESIS_HASH };
    }

    let expectedPrevHash = GENESIS_HASH;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      const expectedSeq = i + 1;
      if (ev.sequence !== expectedSeq) {
        return {
          valid: false,
          eventCount: events.length,
          headHash: events[events.length - 1]!.hash,
          brokenAtSequence: ev.sequence,
          reason: `Sequence gap detected: expected ${expectedSeq}, got ${ev.sequence}`,
        };
      }
      if (ev.prevHash !== expectedPrevHash) {
        return {
          valid: false,
          eventCount: events.length,
          headHash: events[events.length - 1]!.hash,
          brokenAtSequence: ev.sequence,
          reason: `prevHash mismatch at sequence ${ev.sequence}`,
        };
      }
      const recomputed = computeCustodyEventHash({
        itemId: String(ev.itemId),
        sequence: ev.sequence,
        eventType: ev.eventType,
        actorId: String(ev.actorId),
        actorRole: ev.actorRole,
        locationId: ev.locationId ? String(ev.locationId) : null,
        locationLabel: ev.locationLabel,
        notes: ev.notes ?? "",
        metadata: (ev.metadata as Record<string, unknown>) ?? {},
        occurredAt: new Date(ev.occurredAt),
        prevHash: ev.prevHash,
      });

      if (recomputed !== ev.hash) {
        return {
          valid: false,
          eventCount: events.length,
          headHash: events[events.length - 1]!.hash,
          brokenAtSequence: ev.sequence,
          reason: `Hash tamper detected at sequence ${ev.sequence}`,
        };
      }
      expectedPrevHash = ev.hash;
    }

    return {
      valid: true,
      eventCount: events.length,
      headHash: events[events.length - 1]!.hash,
    };
  },

  async recordSecurityCustodyAction(
    input: AppendCustodyEventInput & { newStatus?: "IN_CUSTODY" | "RETURNED" | "DISPOSED" },
    requestId?: string,
  ) {
    const item = await ItemModel.findById(input.itemId);
    if (!item) throw new NotFoundError("Item");

    const ev = await this.appendEvent(input);
    if (input.newStatus) {
      await ItemModel.updateOne(
        { _id: item._id, version: item.version },
        { $set: { status: input.newStatus }, $inc: { version: 1 } },
      );
      invalidateBoardCache();
      emitBoardUpdate({
        itemId: String(item._id),
        type: item.type,
        status: input.newStatus,
        action: "UPDATED",
      });
    }
    await recordAuditLog({
      actorId: input.actorId,
      actorRole: input.actorRole,
      action: `CUSTODY_${input.eventType}`,
      targetType: "Item",
      targetId: input.itemId,
      requestId,
      metadata: { sequence: ev.sequence, locationLabel: input.locationLabel },
    });
    return ev;
  },
};
