import { NotFoundError, AppError } from "@/server/policies/errors";
import { taxonomyRepository } from "@/server/repositories/taxonomyRepository";
import { recordAuditLog } from "./auditService";
import type {
  CreateCategoryInput,
  CreateLocationInput,
  UpdateCategoryInput,
  UpdateLocationInput,
} from "@/server/validators/taxonomy";

export const taxonomyService = {
  async listCategories(includeInactive = false) {
    return taxonomyRepository.listCategories(!includeInactive);
  },

  async createCategory(input: CreateCategoryInput, adminId: string, requestId?: string) {
    if (input.defaultAgeingDisposeDays <= input.defaultAgeingNotifyDays) {
      throw new AppError(
        "INVALID_AGEING_DAYS",
        "Disposal days must be greater than notification days",
        400,
      );
    }
    const cat = await taxonomyRepository.createCategory(input);
    await recordAuditLog({
      actorId: adminId,
      actorRole: "ADMIN",
      action: "CATEGORY_CREATED",
      targetType: "Category",
      targetId: cat._id.toString(),
      requestId,
      metadata: { slug: cat.slug },
    });
    return cat;
  },

  async updateCategory(
    id: string,
    input: UpdateCategoryInput,
    adminId: string,
    requestId?: string,
  ) {
    const updated = await taxonomyRepository.updateCategory(id, input);
    if (!updated) throw new NotFoundError("Category");
    await recordAuditLog({
      actorId: adminId,
      actorRole: "ADMIN",
      action: "CATEGORY_UPDATED",
      targetType: "Category",
      targetId: id,
      requestId,
    });
    return updated;
  },

  async deleteCategory(id: string, adminId: string, requestId?: string) {
    const ok = await taxonomyRepository.deleteCategory(id);
    if (!ok) throw new NotFoundError("Category");
    await recordAuditLog({
      actorId: adminId,
      actorRole: "ADMIN",
      action: "CATEGORY_DELETED",
      targetType: "Category",
      targetId: id,
      requestId,
    });
    return { deleted: true };
  },

  async listLocations(includeInactive = false) {
    return taxonomyRepository.listLocations(!includeInactive);
  },

  async createLocation(input: CreateLocationInput, adminId: string, requestId?: string) {
    const loc = await taxonomyRepository.createLocation(input);
    await recordAuditLog({
      actorId: adminId,
      actorRole: "ADMIN",
      action: "LOCATION_CREATED",
      targetType: "CampusLocation",
      targetId: loc._id.toString(),
      requestId,
      metadata: { code: loc.code },
    });
    return loc;
  },

  async updateLocation(
    id: string,
    input: UpdateLocationInput,
    adminId: string,
    requestId?: string,
  ) {
    const updated = await taxonomyRepository.updateLocation(id, input);
    if (!updated) throw new NotFoundError("CampusLocation");
    await recordAuditLog({
      actorId: adminId,
      actorRole: "ADMIN",
      action: "LOCATION_UPDATED",
      targetType: "CampusLocation",
      targetId: id,
      requestId,
    });
    return updated;
  },

  async deleteLocation(id: string, adminId: string, requestId?: string) {
    const ok = await taxonomyRepository.deleteLocation(id);
    if (!ok) throw new NotFoundError("CampusLocation");
    await recordAuditLog({
      actorId: adminId,
      actorRole: "ADMIN",
      action: "LOCATION_DELETED",
      targetType: "CampusLocation",
      targetId: id,
      requestId,
    });
    return { deleted: true };
  },
};
