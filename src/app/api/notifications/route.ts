import { NextResponse } from "next/server";
import { requireAuth, withApiHandler } from "@/server/policies/rbac";
import { NotificationModel } from "@/server/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async () => {
  const actor = await requireAuth();
  const notifications = await NotificationModel.find({ userId: actor.id })
    .sort({ createdAt: -1 })
    .limit(30)
    .lean();
  const unreadCount = await NotificationModel.countDocuments({
    userId: actor.id,
    readAt: null,
  });
  return NextResponse.json({ notifications, unreadCount });
});

export const PATCH = withApiHandler(async () => {
  const actor = await requireAuth();
  await NotificationModel.updateMany(
    { userId: actor.id, readAt: null },
    { $set: { readAt: new Date() } },
  );
  return NextResponse.json({ markedRead: true });
});
