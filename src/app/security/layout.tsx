import { redirect } from "next/navigation";
import { getSessionActor } from "@/server/policies/rbac";

export default async function SecurityLayout({ children }: { children: React.ReactNode }) {
  const actor = await getSessionActor();
  if (!actor) {
    redirect("/login");
  }
  if (actor.role !== "SECURITY" && actor.role !== "ADMIN") {
    redirect("/board");
  }
  return <>{children}</>;
}
