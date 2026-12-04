import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { welcomeDemoAllowed } from "@/server/welcome/demoAccess";
import WelcomeDemo from "../../dashboard/concierge/welcome/WelcomeDemo";
import type { DemoScenario } from "../../dashboard/concierge/welcome/demoModel";

export default async function WelcomeDemoPage({ searchParams }: { searchParams: Promise<{ etat?: string }> }) {
  if (!welcomeDemoAllowed(await headers())) notFound();
  const { etat } = await searchParams;
  const scenario: DemoScenario = etat === "vide" || etat === "erreur" || etat === "sans-logement" || etat === "depublie" ? etat : "standard";
  return <WelcomeDemo key={scenario} scenario={scenario} />;
}
