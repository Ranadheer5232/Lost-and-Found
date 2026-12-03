import type {
  ICampusLocation,
  ICategory,
  IItem,
  IItemImage,
} from "@/server/models";
import type { ItemStatus, ItemType } from "@/lib/constants";

export interface PublicItemDTO {
  id: string;
  type: ItemType;
  status: ItemStatus;
  title: string;
  redactedDescription: string;
  category: {
    id: string;
    name: string;
    slug: string;
  };
  generalArea: string;
  zone: string;
  building: string;
  occurredAt: string;
  attributes: {
    color?: string;
    brand?: string;
    size?: string;
  };
  blurredImageUrls: string[];
  createdAt: string;
}

export interface ReporterItemDTO extends PublicItemDTO {
  description: string;
  locationName: string;
  thumbImageUrls: string[];
  attributes: {
    color?: string;
    brand?: string;
    size?: string;
    marks?: string;
  };
  qrCodeToken: string;
  version: number;
}

export interface PrivateDetailsPlain {
  serialNumber?: string;
  wallpaper?: string;
  contents?: string;
  scratches?: string;
  engraving?: string;
  exactSpot?: string;
  notes?: string;
}

export interface SecurityItemDTO extends ReporterItemDTO {
  reportedBy: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
  originalImageUrls: string[];
  privateDetails: PrivateDetailsPlain | null;
  verificationQuestions: Array<{
    questionId: string;
    prompt: string;
    tolerance: string;
  }>;
}

/**
 * Redacts potential serial numbers, emails, phone numbers, campus IDs,
 * and category-specific sensitive terms from public item descriptions.
 */
export function redactSensitiveText(text: string, extraTerms: string[] = []): string {
  let out = text
    // Email addresses
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]")
    // Phone numbers
    .replace(/(\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g, "[REDACTED_PHONE]")
    // Long alphanumeric serial / ID strings (6+ chars containing digits)
    .replace(/\b(?=[A-Z0-9-]*\d)[A-Z0-9-]{6,}\b/gi, "[REDACTED_ID]");

  for (const term of extraTerms) {
    const clean = term.trim();
    if (!clean) continue;
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`\\b${escaped}\\b`, "gi"), "[REDACTED]");
  }
  return out;
}

function toFileUrl(key: string): string {
  return `/api/files/${key}`;
}

export function toPublicDTO(
  item: Pick<
    IItem,
    | "_id"
    | "type"
    | "status"
    | "title"
    | "redactedDescription"
    | "customLocation"
    | "generalArea"
    | "occurredAt"
    | "attributes"
    | "images"
    | "createdAt"
  >,
  category: Pick<ICategory, "_id" | "name" | "slug"> | null,
  location: Pick<ICampusLocation, "zone" | "building" | "publicAreaLabel"> | null,
): PublicItemDTO {
  const images = (item.images ?? []) as IItemImage[];
  return {
    id: String(item._id),
    type: item.type,
    status: item.status,
    title: item.title,
    redactedDescription: item.redactedDescription,
    category: category
      ? { id: String(category._id), name: category.name, slug: category.slug }
      : { id: "", name: "Uncategorized", slug: "uncategorized" },
    generalArea: item.generalArea || location?.publicAreaLabel || "Campus Area",
    zone: location?.zone || (item.customLocation ? "Manual Entry" : "Campus"),
    building: location?.building || (item.customLocation ? item.generalArea : "General"),
    occurredAt: new Date(item.occurredAt).toISOString(),
    attributes: {
      color: item.attributes?.color,
      brand: item.attributes?.brand,
      size: item.attributes?.size,
    },
    blurredImageUrls: images.map((img) => toFileUrl(img.blurredKey)),
    createdAt: new Date(item.createdAt).toISOString(),
  };
}

export function toReporterDTO(
  item: IItem,
  category: Pick<ICategory, "_id" | "name" | "slug"> | null,
  location: Pick<ICampusLocation, "name" | "zone" | "building" | "publicAreaLabel"> | null,
): ReporterItemDTO {
  const pub = toPublicDTO(item, category, location);
  const images = (item.images ?? []) as IItemImage[];
  return {
    ...pub,
    description: item.description,
    locationName: location?.name || item.customLocation || item.generalArea,
    thumbImageUrls: images.map((img) => toFileUrl(img.thumbKey)),
    attributes: {
      color: item.attributes?.color,
      brand: item.attributes?.brand,
      size: item.attributes?.size,
      marks: item.attributes?.marks,
    },
    qrCodeToken: item.qrCodeToken,
    version: item.version,
  };
}

export function toSecurityDTO(
  item: IItem,
  category: Pick<ICategory, "_id" | "name" | "slug"> | null,
  location: Pick<ICampusLocation, "name" | "zone" | "building" | "publicAreaLabel"> | null,
  reporter: { id: string; name: string; email: string; role: string } | null,
  privateDetails: PrivateDetailsPlain | null,
  verificationQuestions: Array<{ questionId: string; prompt: string; tolerance: string }>,
): SecurityItemDTO {
  const rep = toReporterDTO(item, category, location);
  const images = (item.images ?? []) as IItemImage[];
  return {
    ...rep,
    reportedBy: reporter,
    originalImageUrls: images.map((img) => toFileUrl(img.originalKey)),
    privateDetails,
    verificationQuestions,
  };
}
