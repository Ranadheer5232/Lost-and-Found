import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connectDB } from "@/server/db/connect";
import { auth } from "@/server/auth/auth";
import { itemService } from "@/server/services/itemService";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  try {
    await connectDB();
    const item = await itemService.getPublicItemById(params.id);
    return {
      title: `${item.title} (${item.generalArea})`,
      description: item.redactedDescription.slice(0, 150),
    };
  } catch {
    return { title: "Found Item" };
  }
}

export default async function PublicItemDetailPage({
  params,
}: {
  params: { id: string };
}) {
  let item;
  let isReporter = false;
  try {
    await connectDB();
    item = await itemService.getPublicItemById(params.id);
    const session = await auth().catch(() => null);
    isReporter = await itemService.isItemReporter(params.id, session?.user?.id);
  } catch {
    notFound();
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge tone="info">{item.category.name}</Badge>
              <Badge tone="neutral">{item.status}</Badge>
            </div>
            <span className="text-xs text-muted-foreground">
              Reported: {formatDate(item.occurredAt)}
            </span>
          </div>
          <CardTitle className="pt-2 text-2xl">{item.title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {item.blurredImageUrls.length > 0 ? (
            <div className="grid grid-cols-2 gap-3">
              {item.blurredImageUrls.map((url, idx) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={url}
                  src={url}
                  alt={`Blurred view ${idx + 1} of ${item.title}`}
                  className="h-48 w-full rounded-lg border border-border object-cover"
                />
              ))}
            </div>
          ) : null}

          <p className="text-sm leading-relaxed">{item.redactedDescription}</p>

          <dl className="grid gap-3 rounded-lg bg-muted/50 p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">General Campus Area</dt>
              <dd className="font-medium">{item.generalArea}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Zone</dt>
              <dd className="font-medium">{item.zone}</dd>
            </div>
            {item.attributes.color ? (
              <div>
                <dt className="text-xs text-muted-foreground">Color</dt>
                <dd className="font-medium">{item.attributes.color}</dd>
              </div>
            ) : null}
            {item.attributes.brand ? (
              <div>
                <dt className="text-xs text-muted-foreground">Brand</dt>
                <dd className="font-medium">{item.attributes.brand}</dd>
              </div>
            ) : null}
          </dl>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {["RETURNED", "DISPOSED"].includes(item.status) ? (
              <span className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
                This item has already been returned and closed.
              </span>
            ) : item.type === "FOUND" && isReporter ? (
              <span className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
                You reported this found item, so ownership verification questions are hidden.
              </span>
            ) : item.type === "FOUND" ? (
              <Link href={`/items/${item.id}/claim`}>
                <Button>Verify Ownership &amp; Claim</Button>
              </Link>
            ) : (
              <Link href="/report/found">
                <Button>I Found This Item</Button>
              </Link>
            )}
            <Link href="/board">
              <Button variant="outline">Back to Register</Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
