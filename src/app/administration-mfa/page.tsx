import { redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/server/auth/authOptions";
import { resolvePrincipalRights } from "@/server/auth/principalRights";
import { AdminMfaForm } from "./AdminMfaForm";
import styles from "./AdminMfa.module.scss";

export default async function AdminMfaPage() {
  await connection();
  if (!process.env.PLANETLS_ADMIN_MFA) redirect("/login");
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const rights = await resolvePrincipalRights({ principalProfileId: session.user.id });
  if (!rights.ok || (rights.context.role !== "admin" && rights.context.role !== "super_admin")) redirect("/unauthorized");

  return (
    <main className={styles.main}>
      <section className={styles.card} aria-labelledby="admin-mfa-title">
        <h1 id="admin-mfa-title">Vérification de l’accès Administration</h1>
        <AdminMfaForm />
      </section>
    </main>
  );
}
