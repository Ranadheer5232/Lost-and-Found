import { NextResponse } from "next/server";
import { requireAuth, withApiHandler } from "@/server/policies/rbac";
import { enforceRateLimit } from "@/server/policies/rateLimit";
import { AppError } from "@/server/policies/errors";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  processAndStoreItemImage,
} from "@/server/services/imageService";

export const runtime = "nodejs";

export const POST = withApiHandler(async (req) => {
  const actor = await requireAuth();
  await enforceRateLimit(`upload:user:${actor.id}`, 30, 3600);

  const formData = await req.formData();
  const files = formData.getAll("files");
  if (files.length === 0) {
    throw new AppError("NO_FILES", "At least one image file is required", 400);
  }
  if (files.length > 5) {
    throw new AppError("TOO_MANY_FILES", "Maximum 5 images per upload", 400);
  }

  const processed = [];
  for (const entry of files) {
    if (!(entry instanceof File)) {
      throw new AppError("INVALID_FILE", "Invalid upload entry", 400);
    }
    if (entry.size <= 0 || entry.size > MAX_IMAGE_BYTES) {
      throw new AppError("FILE_TOO_LARGE", "Image must be between 1 byte and 5 MB", 400);
    }
    if (entry.type && !ALLOWED_IMAGE_MIME_TYPES.has(entry.type)) {
      throw new AppError("UNSUPPORTED_MEDIA", "Only JPEG, PNG, and WebP images are allowed", 400);
    }
    const arrayBuffer = await entry.arrayBuffer();
    const img = await processAndStoreItemImage(Buffer.from(arrayBuffer), entry.type);
    processed.push(img);
  }

  return NextResponse.json({ images: processed }, { status: 201 });
});
