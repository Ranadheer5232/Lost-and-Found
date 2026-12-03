import Link from "next/link";
import { connectDB } from "@/server/db/connect";
import { publicBoardService } from "@/server/services/publicBoardService";
import { ItemModel } from "@/server/models";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let openFound = 0;
  let openLost = 0;
  let returnedTotal = 0;
  let latestItems: Awaited<ReturnType<typeof publicBoardService.listPublicBoard>>["items"] = [];

  try {
    await connectDB();
    const [foundCount, lostCount, retCount, board] = await Promise.all([
      ItemModel.countDocuments({
        type: "FOUND",
        status: { $in: ["REPORTED", "IN_CUSTODY", "MATCHED", "AGEING"] },
      }),
      ItemModel.countDocuments({
        type: "LOST",
        status: { $in: ["REPORTED", "MATCHED"] },
      }),
      ItemModel.countDocuments({ status: "RETURNED" }),
      publicBoardService.listPublicBoard({ type: "ALL", limit: 6 }),
    ]);
    openFound = foundCount;
    openLost = lostCount;
    returnedTotal = retCount;
    latestItems = board.items;
  } catch {
    // Render page shell cleanly if DB is temporarily unreachable
  }

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      <section className="grid gap-8 border-b border-border pb-8 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            Campus Safety &amp; Student Welfare
          </p>
          <h1 className="font-serif text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Lost and Found Portal
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Use this register to check items turned in across LPU academic blocks, hostels, and
            Uni Mall, or file a lost item notice. Serial numbers and exact drop spots are kept
            confidential by Campus Security until ownership is verified in person.
          </p>

          <div className="flex flex-wrap gap-3 pt-1">
            <Link href="/board">
              <Button size="lg">Browse Live Register</Button>
            </Link>
            <Link href="/report/lost">
              <Button variant="outline" size="lg">
                File a Lost Report
              </Button>
            </Link>
            <Link href="/report/found">
              <Button variant="outline" size="lg">
                Log a Found Item
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-border pt-5">
            <div>
              <p className="text-2xl font-bold tabular-nums">{openFound}</p>
              <p className="text-xs text-muted-foreground">Found items in custody / open</p>
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{openLost}</p>
              <p className="text-xs text-muted-foreground">Active lost notices</p>
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{returnedTotal}</p>
              <p className="text-xs text-muted-foreground">Verified returns</p>
            </div>
          </div>
        </div>

        <aside className="rounded-md border border-border bg-card p-5 lg:col-span-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">
            Campus Security Drop-Off &amp; Claim Rules
          </h2>
          <ol className="mt-3 list-decimal space-y-2.5 pl-4 text-sm text-muted-foreground">
            <li>
              Found ID cards, laptops, or wallets should be handed over at{" "}
              <strong className="text-foreground">Uni Centre Block 14 (Room 102)</strong> or the
              nearest block guard desk.
            </li>
            <li>
              Photos shown on the public register are intentionally blurred so only the rightful
              owner can answer hidden verification questions.
            </li>
            <li>
              Once your claim is verified, collect your item with your LPU UMS ID card and the
              6-digit handover OTP issued to your account.
            </li>
          </ol>
          <div className="mt-4 rounded border border-border bg-secondary/50 p-3 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">LPU Security Control Room</p>
            <p className="mt-0.5">Block 14 Ground Floor • Jalandhar-Delhi G.T. Road, Phagwara</p>
            <p>Helpdesk: +91-1824-517000 • security@lpu.in</p>
          </div>
        </aside>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Latest Entries in the Register</h2>
          <Link href="/board" className="text-sm font-medium text-primary hover:underline">
            View all reports &rarr;
          </Link>
        </div>

        {latestItems.length === 0 ? (
          <p className="rounded-md border border-border bg-card p-6 text-sm text-muted-foreground">
            No active entries right now. File a lost or found report to update the register.
          </p>
        ) : (
          <div className="divide-y divide-border rounded-md border border-border bg-card">
            {latestItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="flex items-center gap-3">
                  <Badge tone={item.type === "FOUND" ? "info" : "warning"}>{item.type}</Badge>
                  <div>
                    <Link href={`/board/${item.id}`} className="font-medium hover:underline">
                      {item.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {item.category.name} • {item.generalArea} • {formatDate(item.occurredAt)}
                    </p>
                  </div>
                </div>
                <Link href={`/board/${item.id}`}>
                  <Button variant="outline" size="sm">
                    Details
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
