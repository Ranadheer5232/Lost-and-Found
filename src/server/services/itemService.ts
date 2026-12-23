import crypto from "crypto";
import { isPubliclyVisibleStatus } from "@/lib/constants";
import { itemRepository } from "@/server/repositories/itemRepository";
import { taxonomyRepository } from "@/server/repositories/taxonomyRepository";
import { userRepository } from "@/server/repositories/userRepository";
import {
  decryptJson,
  encryptJson,
  encryptString,
  hashNormalizedAnswer,
} from "@/server/security/crypto";
import {
  redactSensitiveText,
  toPublicDTO,
  toReporterDTO,
  toSecurityDTO,
  type PrivateDetailsPlain,
} from "@/server/dtos/itemDto";
import { AppError, ForbiddenError, NotFoundError } from "@/server/policies/errors";
import type { AuthenticatedActor } from "@/server/policies/guards";
import { custodyService } from "./custodyService";
import { recordAuditLog } from "./auditService";
import { generateEmbedding } from "@/server/matching/embeddings";
import { invalidateBoardCache } from "@/server/providers/cache";
import { emitBoardUpdate } from "@/server/providers/notification";
import type { CreateItemInput } from "@/server/validators/item";
import type { IVerificationQuestionStored } from "@/server/models";

type PostItemCreateHook = (itemId: string) => Promise<void>;
let onItemCreatedHook: PostItemCreateHook | null = null;

export function registerOnItemCreatedHook(hook: PostItemCreateHook): void {
  onItemCreatedHook = hook;
}

export const itemService = {
  async createReport(
    input: CreateItemInput,
    actor: AuthenticatedActor,
    requestId?: string,
    ip?: string,
  ) {
    const useSelectedLocation = Boolean(
      input.locationId && input.locationId !== "__OTHER__" && input.locationId.trim().length > 0,
    );
    const [category, location] = await Promise.all([
      taxonomyRepository.findCategoryById(input.categoryId),
      useSelectedLocation
        ? taxonomyRepository.findLocationById(input.locationId!)
        : Promise.resolve(null),
    ]);
    if (!category || !category.active) {
      throw new NotFoundError("Category");
    }
    if (useSelectedLocation && (!location || !location.active)) {
      throw new NotFoundError("CampusLocation");
    }

    const customLocation = useSelectedLocation ? undefined : input.customLocation?.trim();
    if (!location && (!customLocation || customLocation.length < 2)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Select a campus location or enter an address manually",
        400,
      );
    }

    const redactedDescription = redactSensitiveText(
      input.description,
      category.sensitiveTerms ?? [],
    );
    const generalArea = location
      ? location.publicAreaLabel
      : redactSensitiveText(customLocation!, category.sensitiveTerms ?? []).slice(0, 120);

    const qrCodeToken = crypto.randomBytes(16).toString("hex");
    const embedding = await generateEmbedding(
      `${input.title} ${redactedDescription} ${generalArea} ${input.attributes?.color ?? ""} ${input.attributes?.brand ?? ""}`,
    );
    const item = await itemRepository.createItem({
      type: input.type,
      status: "REPORTED",
      title: input.title,
      description: input.description,
      redactedDescription,
      categoryId: category._id.toString(),
      locationId: location ? location._id.toString() : null,
      customLocation,
      generalArea,
      occurredAt: input.occurredAt,
      reportedById: actor.id,
      images: input.images,
      attributes: input.attributes ?? {},
      qrCodeToken,
      embedding,
    });

    if (input.type === "FOUND" && input.privateDetails && input.verificationQuestions) {
      const encryptedDetails = encryptJson(input.privateDetails);
      const questions: IVerificationQuestionStored[] = input.verificationQuestions.map((q) => {
        const encAns = encryptString(q.expectedAnswer);
        return {
          questionId: crypto.randomUUID(),
          prompt: q.prompt,
          answerHash: hashNormalizedAnswer(q.expectedAnswer),
          answerKeyVersion: encAns.keyVersion,
          answerIv: encAns.iv,
          answerAuthTag: encAns.authTag,
          answerCiphertext: encAns.ciphertext,
          tolerance: q.tolerance,
        };
      });

      await itemRepository.createPrivateDetails({
        itemId: item._id.toString(),
        keyVersion: encryptedDetails.keyVersion,
        iv: encryptedDetails.iv,
        authTag: encryptedDetails.authTag,
        ciphertext: encryptedDetails.ciphertext,
        verificationQuestions: questions,
      });
    }

    await custodyService.appendEvent({
      itemId: item._id.toString(),
      eventType: input.type === "FOUND" ? "REPORTED_FOUND" : "REPORTED_LOST",
      actorId: actor.id,
      actorRole: actor.role,
      locationId: location ? location._id.toString() : null,
      locationLabel: location?.name ?? customLocation ?? item.generalArea,
      notes: `${input.type} report submitted`,
      occurredAt: new Date(),
    });

    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: `ITEM_REPORTED_${input.type}`,
      targetType: "Item",
      targetId: item._id.toString(),
      requestId,
      ip,
    });

    invalidateBoardCache();
    emitBoardUpdate({
      itemId: item._id.toString(),
      type: item.type,
      status: item.status,
      action: "CREATED",
    });

    if (onItemCreatedHook) {
      await onItemCreatedHook(item._id.toString());
    }

    return toReporterDTO(item, category, location);
  },

  async getMyReports(actor: AuthenticatedActor) {
    const items = await itemRepository.findByReporter(actor.id);
    const [categories, locations] = await Promise.all([
      taxonomyRepository.listCategories(false),
      taxonomyRepository.listLocations(false),
    ]);
    const catMap = new Map(categories.map((c) => [c._id.toString(), c]));
    const locMap = new Map(locations.map((l) => [l._id.toString(), l]));

    return items.map((item) =>
      toReporterDTO(
        item,
        catMap.get(item.categoryId.toString()) ?? null,
        item.locationId ? (locMap.get(item.locationId.toString()) ?? null) : null,
      ),
    );
  },

  async getItemForActor(itemId: string, actor: AuthenticatedActor | null) {
    const item = await itemRepository.findById(itemId);
    if (!item) throw new NotFoundError("Item");

    const [category, location] = await Promise.all([
      taxonomyRepository.findCategoryById(item.categoryId.toString()),
      item.locationId
        ? taxonomyRepository.findLocationById(item.locationId.toString())
        : Promise.resolve(null),
    ]);

    // Privileged staff (Security / Admin) receive full Security DTO including decrypted private details
    if (actor && (actor.role === "SECURITY" || actor.role === "ADMIN")) {
      const [reporter, privDoc] = await Promise.all([
        userRepository.findById(item.reportedById.toString()),
        itemRepository.findPrivateDetailsByItemId(item._id.toString()),
      ]);

      const privateDetails = privDoc
        ? decryptJson<PrivateDetailsPlain>({
            keyVersion: privDoc.keyVersion,
            iv: privDoc.iv,
            authTag: privDoc.authTag,
            ciphertext: privDoc.ciphertext,
          })
        : null;

      const verificationQuestions = (privDoc?.verificationQuestions ?? []).map((q) => ({
        questionId: q.questionId,
        prompt: q.prompt,
        tolerance: q.tolerance,
      }));

      return {
        visibility: "SECURITY" as const,
        item: toSecurityDTO(
          item,
          category,
          location,
          reporter
            ? {
                id: reporter._id.toString(),
                name: reporter.name,
                email: reporter.email,
                role: reporter.role,
              }
            : null,
          privateDetails,
          verificationQuestions,
        ),
      };
    }

    // Reporter owns their own item
    if (actor && item.reportedById.toString() === actor.id) {
      return {
        visibility: "REPORTER" as const,
        item: toReporterDTO(item, category, location),
      };
    }

    // Unauthenticated or non-owner can ONLY view public FOUND items via public DTO
    if (item.type !== "FOUND") {
      throw new ForbiddenError("You do not have permission to view this lost report");
    }
    if (!isPubliclyVisibleStatus(item.status)) {
      throw new NotFoundError("Item");
    }

    return {
      visibility: "PUBLIC" as const,
      item: toPublicDTO(item, category, location),
    };
  },

  async getPublicItemById(itemId: string) {
    const item = await itemRepository.findById(itemId);
    if (!item || !isPubliclyVisibleStatus(item.status)) {
      throw new NotFoundError("Item");
    }
    const [category, location] = await Promise.all([
      taxonomyRepository.findCategoryById(item.categoryId.toString()),
      item.locationId
        ? taxonomyRepository.findLocationById(item.locationId.toString())
        : Promise.resolve(null),
    ]);
    return toPublicDTO(item, category, location);
  },

  async isItemReporter(itemId: string, userId?: string): Promise<boolean> {
    if (!userId) return false;
    const item = await itemRepository.findById(itemId);
    if (!item) return false;
    return item.reportedById.toString() === userId;
  },

  async getQuestionPromptsForClaim(itemId: string, actorId?: string) {
    const item = await itemRepository.findById(itemId);
    if (!item || item.type !== "FOUND") {
      throw new NotFoundError("Found item");
    }
    if (actorId && item.reportedById.toString() === actorId) {
      throw new ForbiddenError(
        "You reported this found item, so you cannot answer verification questions or claim it.",
      );
    }
    if (["RETURNED", "DISPOSED"].includes(item.status)) {
      throw new AppError("ITEM_CLOSED", "This item is no longer available for claims", 400);
    }
    const privDoc = await itemRepository.findPrivateDetailsByItemId(itemId);
    if (!privDoc || privDoc.verificationQuestions.length === 0) {
      throw new AppError(
        "NO_QUESTIONS",
        "This item does not have verification questions configured",
        400,
      );
    }
    // Never return expected answers or hashes!
    return privDoc.verificationQuestions.map((q) => ({
      questionId: q.questionId,
      prompt: q.prompt,
    }));
  },
};
