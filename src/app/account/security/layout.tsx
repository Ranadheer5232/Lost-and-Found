import { redirect } from "next/navigation";
import { getSessionActor } from "@/server/policies/rbac";

export default async function AccountSecurityLayout({ children }: { children: React.ReactNode }) {
  const actor = await getSessionActor();
  if (!actor) {
    redirect("/login");
  }
  return <>{children}</>;
}
