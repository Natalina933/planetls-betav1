"use client";

import { useState } from "react";
import { useCurrentUser } from "@/app/components/hooks/useCurrentUser";
import { DashboardLoadingScreen } from "@/components/dashboard";
import { OwnerCockpit } from "@/features/owner-dashboard/OwnerDashboardView";
import { ownerDashboardContent as copy } from "@/features/owner-dashboard/ownerDashboardContent";
import { getOwnerOnboardingProgress, getOwnerProfilePreferences } from "@/features/owner-preferences/profilePreferences";
import OwnerPostSignupOnboarding from "./OwnerPostSignupOnboarding";
import { useOwnerDashboardData } from "./useOwnerDashboardData";

function getOnboardingDeferredKey(userId: string) {
  return `planetls:onboarding-deferred:owner:${userId}`;
}

export default function OwnerDashboardPage() {
  const { user, loading, isAuthenticated } = useCurrentUser();
  if (loading) return <DashboardLoadingScreen label={copy.loading} />;
  if (!isAuthenticated || !user?.id) return null;
  return <OwnerSession key={String(user.id)} user={user} isAuthenticated={isAuthenticated} />;
}

function OwnerSession({ user, isAuthenticated }: {
  user: NonNullable<ReturnType<typeof useCurrentUser>["user"]>;
  isAuthenticated: boolean;
}) {
  const data = useOwnerDashboardData(isAuthenticated, { missionLimit: 24 });
  const [override, setOnboardingOpen] = useState<boolean | null>(null);
  const [deferred] = useState(() => {
    try {
      return window.sessionStorage.getItem(getOnboardingDeferredKey(String(user.id))) === "true";
    } catch {
      return false;
    }
  });
  const onboardingOpen = override ?? (user.onboarding_complete === false && !deferred);

  if (data.loading) return <DashboardLoadingScreen label={copy.loading} />;
  if (data.error) return <div role="alert"><p>{data.error}</p><button onClick={() => window.location.reload()}>{copy.retry}</button></div>;

  const ownerPreferences = getOwnerProfilePreferences(user.availability_hours);
  const ownerProgress = getOwnerOnboardingProgress(ownerPreferences.ownerOnboardingV1);
  const resumeOwnerOnboarding = () => {
    try {
      window.sessionStorage.removeItem(getOnboardingDeferredKey(String(user.id)));
    } catch {
      // La configuration reste accessible même si sessionStorage est indisponible.
    }
    setOnboardingOpen(true);
  };
  const postponeOwnerOnboarding = () => {
    try {
      window.sessionStorage.setItem(getOnboardingDeferredKey(String(user.id)), "true");
    } catch {
      // Le report ne doit jamais bloquer la fermeture.
    }
    setOnboardingOpen(false);
  };

  return <>
    <OwnerCockpit
      key={ownerPreferences.ownerOnboardingV1?.managementMode ?? "unknown"}
      management={ownerPreferences.ownerOnboardingV1?.managementMode ?? "unknown"}
      data={data}
      name={user.firstName || user.username || "Propriétaire"}
      userId={String(user.id)}
      configurationStatus={{
        completed: ownerProgress.completed,
        total: ownerProgress.total,
        isComplete: ownerProgress.isComplete,
        onResume: resumeOwnerOnboarding,
      }}
    />
    <OwnerPostSignupOnboarding
      open={onboardingOpen && !ownerProgress.isComplete}
      currentStep={ownerProgress.nextStep}
      onClose={() => setOnboardingOpen(false)}
      onPostpone={postponeOwnerOnboarding}
    />
  </>;
}
