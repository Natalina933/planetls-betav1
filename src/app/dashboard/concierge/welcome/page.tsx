import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/server/auth/authOptions";
import { resolvePrincipalRights } from "@/server/auth/principalRights";
import { welcomeDemoAllowed } from "@/server/welcome/demoAccess";
import WelcomeDemo from "./WelcomeDemo";

export default async function ConciergeWelcomePage() {
  if (!welcomeDemoAllowed(await headers())) notFound();
  const session = await auth();
  const rights = await resolvePrincipalRights(session?.user?.id ? { principalProfileId: session.user.id } : null);
  if (!rights.ok || !["concierge", "concierge_pro"].includes(rights.context.role)) {
    return <main><h1>{!rights.ok && rights.kind === "unavailable" ? "Fonctionnalité indisponible" : "Accès refusé"}</h1></main>;
  }
  return <WelcomeDemo scenario="standard" />;
}
