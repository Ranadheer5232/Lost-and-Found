"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/utils";

export default function ItemDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, isLoading, error } = useQuery({
    queryKey: ["item", params.id],
    queryFn: async () => {
      const res = await fetch(`/api/items/${params.id}`);
      if (!res.ok) throw new Error("Item not found or unauthorized");
      return res.json();
    },
  });

  if (isLoading) {
    return <main className="mx-auto max-w-4xl px-4 py-8 text-sm">Loading item details...</main>;
  }
  if (error || !data?.item) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8 text-sm text-destructive">
        Item unavailable or you do not have permission to view it.
      </main>
    );
  }

  const { visibility, item } = data;
  const imageUrls: string[] =
    visibility === "SECURITY"
      ? item.originalImageUrls
      : visibility === "REPORTER"
        ? item.thumbImageUrls
        : item.blurredImageUrls;

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge tone={item.type === "FOUND" ? "info" : "warning"}>{item.type}</Badge>
              <Badge tone="neutral">{item.status}</Badge>
              <Badge tone="neutral">{item.category.name}</Badge>
            </div>
            <span className="text-xs text-muted-foreground">Visibility: {visibility}</span>
          </div>
          <CardTitle className="pt-2 text-2xl">{item.title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {imageUrls?.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {imageUrls.map((url, idx) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={url}
                  src={url}
                  alt={`${item.title} image ${idx + 1}`}
                  className="h-44 w-full rounded-lg border border-border object-cover"
                />
              ))}
            </div>
          ) : null}

          <p className="text-sm leading-relaxed">
            {visibility === "PUBLIC" ? item.redactedDescription : item.description}
          </p>

          <dl className="grid gap-3 rounded-lg bg-muted/50 p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Area</dt>
              <dd className="font-medium">
                {visibility === "PUBLIC" ? item.generalArea : item.locationName}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Occurred At</dt>
              <dd className="font-medium">{formatDateTime(item.occurredAt)}</dd>
            </div>
            {item.attributes?.color ? (
              <div>
                <dt className="text-xs text-muted-foreground">Color</dt>
                <dd className="font-medium">{item.attributes.color}</dd>
              </div>
            ) : null}
            {item.attributes?.brand ? (
              <div>
                <dt className="text-xs text-muted-foreground">Brand</dt>
                <dd className="font-medium">{item.attributes.brand}</dd>
              </div>
            ) : null}
          </dl>

          {visibility === "SECURITY" && item.privateDetails ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950/50">
              <h3 className="font-semibold text-amber-900 dark:text-amber-200">
                Security-Only Encrypted Private Details
              </h3>
              <pre className="mt-2 whitespace-pre-wrap text-xs">
                {JSON.stringify(item.privateDetails, null, 2)}
              </pre>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {item.type === "FOUND" &&
            visibility !== "REPORTER" &&
            !["RETURNED", "DISPOSED"].includes(item.status) ? (
              <Link href={`/items/${item.id}/claim`}>
                <Button>Claim This Item</Button>
              </Link>
            ) : null}
            {item.type === "FOUND" && visibility === "REPORTER" ? (
              <span className="text-xs text-muted-foreground">
                You reported this found item.
              </span>
            ) : null}
            <Link href={`/custody/${item.id}`}>
              <Button variant="outline">View Custody Timeline</Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
