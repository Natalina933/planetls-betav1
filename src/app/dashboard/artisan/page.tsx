/* Planning Artisan — P2-01
 * Page de planification artisan accessible depuis le dashboard
 */

import { redirect } from "next/navigation";

export default function ArtisanPlanningPage() {
  redirect("/dashboard/provider/planning");
}
