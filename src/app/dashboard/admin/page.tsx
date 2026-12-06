import { requireAdminAccess } from "./adminAccess";
import { loadDailyPilotData } from "./(product-tech)/developpement/dailyPilotSources";
import { AdminWorkspace } from "./AdminWorkspace";

export const dynamic = "force-dynamic";

export default async function AdminDashboard() {
  await requireAdminAccess();
  const daily = await loadDailyPilotData();
  return <AdminWorkspace {...daily} />;
}
