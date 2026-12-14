"use client";

import { useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/Tabs";
import { DailyPilot, type DailyPilotData } from "./(product-tech)/developpement/DailyPilot";
import AdminPlatform from "./AdminPlatform";
import styles from "./AdminDashboard.module.scss";

export function AdminWorkspace(daily: DailyPilotData) {
  const [view, setView] = useState("work");
  const [platformOpened, setPlatformOpened] = useState(false);
  return <div className={styles.workspace}>
    <header className={styles.workspaceHeader}><div><p>PlanetLS · Administration</p><h1>Administration</h1></div><span className={styles.launchBadge}>NO-GO bêta</span></header>
    <Tabs value={view} onValueChange={value => { setView(value); if (value === "platform") setPlatformOpened(true); }}>
      <TabsList className={styles.workspaceTabs} aria-label="Vues Administration">
        <TabsTrigger value="work">Mon espace de travail</TabsTrigger>
        <TabsTrigger value="platform">Activité de la plateforme</TabsTrigger>
      </TabsList>
      <TabsContent value="work" forceMount hidden={view !== "work"}>
        <DailyPilot {...daily} compact summaryOnly showLaunchBadge={false} />
      </TabsContent>
      <TabsContent value="platform" forceMount hidden={view !== "platform"}>
        {platformOpened ? <AdminPlatform /> : null}
      </TabsContent>
    </Tabs>
  </div>;
}
