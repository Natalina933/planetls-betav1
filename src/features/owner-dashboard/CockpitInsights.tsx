import { useEffect, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SERVICE_CATEGORY_ICON_PATHS as serviceIcons } from "@/app/lib/serviceCategoryIcon";
import { ButtonLink, Card, CardHeader, CardBody, PublicIcon } from "@/components/ui";
import type { PendingHousingCollaboration } from "@/features/housing-collaborations/types";
import type { DashboardData } from "./ownerCockpit.types";
import s from "./Cockpit.module.scss";

type Partner = Pick<PendingHousingCollaboration, "id" | "housing" | "concierge">;
export function useActivePartners() {
  const [partners, setPartners] = useState<Partner[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch("/api/housing-collaborations?status=active", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const { items } = await response.json();
        if (!Array.isArray(items) || items.some(item => item?.status !== "active" || typeof item.housing?.name !== "string" || typeof item.concierge?.name !== "string")) throw new Error();
        if (!controller.signal.aborted) setPartners(items.map(({ id, housing, concierge }) => ({ id, housing, concierge })));
      } catch { if (!controller.signal.aborted) setPartners(null); }
    }
    void read();
    return () => controller.abort();
  }, []);
  return partners;
}

export function ActivePartners({ partners }: { partners: ReturnType<typeof useActivePartners> }) {
  const rows = partners;
  return <Card className={s.insight}>
    <CardHeader><h2><PublicIcon src={serviceIcons.users} size={20} /> Collaborations actives</h2></CardHeader>
    <CardBody>
      {rows?.length ? rows.slice(0, 4).map(row => <p key={row.id}><strong>{row.concierge.name}</strong> · {row.housing.name}</p>)
        : <p role="status">{partners === undefined ? "Chargement des collaborations…" : partners === null ? "Collaborations indisponibles." : "Aucune collaboration active dans cette sélection."}</p>}
      <ButtonLink variant="ghost" href="/dashboard/owner/conciergerie/partenaires">Mes partenaires</ButtonLink>
    </CardBody>
  </Card>;
}

export function InvoiceChart({ invoices }: { invoices: DashboardData["invoices"] }) {
  const rows = invoices.flatMap((invoice, index) => {
    const balance = invoice.balance_amount;
    const currency = invoice.currency?.trim().toUpperCase();
    if (typeof balance !== "number" || !Number.isFinite(balance) || !currency || !/^[A-Z]{3}$/.test(currency)
      || !["issued", "overdue", "partially_paid", "paid"].includes(invoice.status ?? "")) return [];
    return [{ label: invoice.invoice_number || "Facture " + (index + 1), balance, currency }];
  });
  const comparable = rows.length > 0 && rows.every(row => row.currency === rows[0].currency);
  return <Card className={s.insight}>
    <CardHeader><h2><PublicIcon src="/icons/integral-svgrepo-com.svg" size={20} /> Soldes des factures</h2></CardHeader>
    <CardBody>
      <p>Ensemble du compte · factures chargées uniquement</p>
      {comparable ? <>
        <ResponsiveContainer width="100%" height={158}>
          <BarChart data={rows}><XAxis dataKey="label" hide /><YAxis width={72} tickFormatter={v => Intl.NumberFormat("fr", { notation: "compact" }).format(v)} />
            <Tooltip /><Bar isAnimationActive={false} name={"Solde en " + rows[0].currency} dataKey="balance" fill="var(--pls-primary)" maxBarSize={42} radius={[5,5,0,0]} />
          </BarChart>
        </ResponsiveContainer>
      </> : <p>— Données incomplètes ou devises différentes</p>}
      {rows.map((row, i) => <p key={i}>{row.label} · <strong>{row.balance.toLocaleString("fr-FR")} {row.currency}</strong></p>)}
      <ButtonLink href="/dashboard/owner/factures" variant="ghost">Consulter les factures</ButtonLink>
    </CardBody>
  </Card>;
}
