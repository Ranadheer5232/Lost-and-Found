import type { Metadata } from "next";
import "./globals.css";
import { getSessionActor } from "@/server/policies/rbac";
import { AppProviders } from "@/components/providers/AppProviders";
import { Navbar } from "@/components/layout/Navbar";

export const metadata: Metadata = {
  title: {
    default: "Lost and Found",
    template: "%s | Lost and Found",
  },
  description:
    "Campus Lost & Found Portal with Ownership Verification and Custody Chain.",
  manifest: "/manifest.json",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let initialUser = null;
  try {
    initialUser = await getSessionActor();
  } catch {
    initialUser = null;
  }

  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background font-sans text-foreground">
        <AppProviders initialUser={initialUser}>
          <Navbar />
          <div className="min-h-[calc(100vh-4rem)]">{children}</div>
        </AppProviders>
      </body>
    </html>
  );
}
