"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useApp } from "@/components/providers/AppProviders";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function SecurityQrLabelPage() {
  const params = useParams<{ itemId: string }>();
  const { user } = useApp();

  const { data, isLoading } = useQuery({
    queryKey: ["item-qr", params.itemId],
    enabled: user?.role === "SECURITY" || user?.role === "ADMIN",
    queryFn: async () => (await fetch(`/api/items/${params.itemId}/qr`)).json(),
  });

  if (user?.role !== "SECURITY" && user?.role !== "ADMIN") {
    return (
      <main className="mx-auto max-w-md px-4 py-10 text-sm text-destructive">
        Security or Admin role required.
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-8">
      <div className="flex justify-end print:hidden">
        <Button size="sm" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print Custody Tag
        </Button>
      </div>

      <Card className="border-2 border-dashed">
        <CardHeader className="text-center">
          <CardTitle>CAMPUSVERIFY CUSTODY TAG</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-3 text-center">
          {isLoading || !data?.qrDataUrl ? (
            <p className="text-sm text-muted-foreground">Generating QR tag...</p>
          ) : (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={data.qrDataUrl}
                alt={`QR code for ${data.title}`}
                className="h-56 w-56 rounded border border-border bg-white p-2"
              />
              <p className="text-base font-bold">{data.title}</p>
              <p className="text-xs text-muted-foreground">
                Status: {data.status} • {data.generalArea}
              </p>
              <code className="rounded bg-muted px-2 py-1 text-[11px]">ID: {data.itemId}</code>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
