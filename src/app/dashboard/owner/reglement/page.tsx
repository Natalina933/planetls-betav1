"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarClock, CreditCard, Files, Wallet } from "lucide-react";
import { Alert, AsyncState, Badge, Button, ButtonLink, Card, DataTable, Input, Select, TableFilters, type DataTableColumn } from "@/components/ui";
import { PageHeader } from "@/components/ui/PageHeader/PageHeader";
import { MetricGroup } from "@/components/ui/StatsCard/MetricGroup";
import { Section } from "@/components/ui/Section";
import { invoiceAmount, invoiceDate, invoiceStatusLabel, invoiceTotals } from "../factures/invoicePresentation";
import { filterPaymentInvoices, hasOutstandingPayment, hasRecordedPayment, isOverduePayment, isPaymentInvoice, paymentProperty, type PaymentInvoice, type PaymentView } from "./paymentPresentation";
import styles from "../factures/OwnerInvoicesOverview.module.scss";

export default function OwnerReglementPage() {
  const [invoices, setInvoices] = useState<PaymentInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<PaymentView>("all");
  const [page, setPage] = useState(1);
  const [today] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" }));

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError(null);
      setInvoices([]);
      try {
        const response = await fetch("/api/invoices?limit=200&requireAvailability=true", { cache: "no-store", signal: controller.signal });
        if (!response.ok) {
          if (!controller.signal.aborted) setError(response.status === 403 ? "Vous n’avez pas accès à ces règlements." :
            response.status === 401 ? "Votre session a expiré. Reconnectez-vous." :
              response.status === 503 ? "La source des factures est temporairement indisponible. Réessayez dans un instant." : "Impossible de charger vos règlements. Réessayez dans un instant.");
          return;
        }
        const payload: unknown = await response.json();
        if (!Array.isArray(payload) || payload.some(row => !row || typeof row !== "object" || typeof row.id !== "string")) {
          throw new Error("Les informations de règlement reçues sont invalides. Réessayez dans un instant.");
        }
        if (!controller.signal.aborted) setInvoices(payload);
      } catch {
        if (!controller.signal.aborted) setError("Impossible de charger vos règlements. Vérifiez votre connexion et vos droits, puis réessayez.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [reload]);

  const eligible = useMemo(() => invoices.filter(isPaymentInvoice), [invoices]);
  const rows = useMemo(() => filterPaymentInvoices(invoices, search, view, today), [invoices, search, view, today]);
  const outstanding = eligible.filter(hasOutstandingPayment);
  const dueTotals = invoiceTotals(outstanding);
  const totals = invoiceTotals(eligible);
  const amounts = (values: ReturnType<typeof invoiceTotals>, field: "paid" | "balance") =>
    values.length ? values.map(total => invoiceAmount(total[field], total.currency)).join(" · ") : "—";
  const pageCount = Math.max(1, Math.ceil(rows.length / 10));
  const currentPage = Math.min(page, pageCount);
  const columns: DataTableColumn<PaymentInvoice>[] = [
    { id: "invoice", label: "Facture / logement", render: row => <><strong>{row.invoice_number || "Facture sans numéro"}</strong><p>{paymentProperty(row)}</p></> },
    { id: "total", label: "Montant facturé", render: row => invoiceAmount(row.total_amount, row.currency || "EUR") },
    { id: "paid", label: "Règlement enregistré", render: row => invoiceAmount(row.paid_amount, row.currency || "EUR") },
    { id: "balance", label: "Solde enregistré", render: row => invoiceAmount(row.balance_amount, row.currency || "EUR") },
    { id: "due", label: "Échéance", render: row => invoiceDate(row.due_date) },
    { id: "recorded", label: "Date de règlement enregistrée", render: row => hasRecordedPayment(row) ? invoiceDate(row.paid_at) : "—" },
    { id: "status", label: "Statut de la facture", render: row => <Badge style={{ whiteSpace: "normal", overflowWrap: "anywhere", maxWidth: "100%" }} variant={row.status === "paid" ? "success" : isOverduePayment(row, today) ? "warning" : "neutral"}>{invoiceStatusLabel(row.status)}</Badge> },
    { id: "actions", label: "Documents", render: row => <ButtonLink href={`/api/invoices/${encodeURIComponent(row.id)}/document`} target="_blank" rel="noreferrer" variant="secondary" size="sm">Consulter</ButtonLink> },
  ];
  function reset() { setSearch(""); setView("all"); setPage(1); }

  return <div className={styles.page} aria-busy={loading}>
    <PageHeader eyebrow="Suivi financier" title="Mes règlements" description="Retrouvez les soldes et les règlements renseignés sur vos factures de prestations." action={<ButtonLink href="/dashboard/owner/factures" variant="secondary">Voir mes factures</ButtonLink>} />
    <Alert tone="info" title="Règlement direct au professionnel">PlanetLS n’encaisse pas vos prestations. Réglez directement le professionnel selon les modalités convenues. Les montants et statuts enregistrés ne constituent pas une preuve bancaire.</Alert>
    {error && <Alert tone="danger" title="Règlements indisponibles" announcement="assertive" action={<Button variant="secondary" onClick={() => setReload(value => value + 1)}>Réessayer</Button>}>{error}</Alert>}
    <MetricGroup className={styles.metrics} aria-label="Synthèse des règlements">
      {[
        { label: "Solde à suivre", value: amounts(dueTotals, "balance"), Icon: Wallet },
        { label: "Règlements enregistrés", value: amounts(totals, "paid"), Icon: CreditCard },
        { label: "Factures avec solde à suivre", value: String(outstanding.length), Icon: Files },
        { label: "Échéances dépassées", value: String(eligible.filter(row => isOverduePayment(row, today)).length), Icon: CalendarClock },
      ].map(({ label, value, Icon }) => <Card className={styles.metric} tone="outlined" key={label}><Icon size={20} aria-hidden="true" /><div><strong>{loading ? "…" : error ? "—" : value}</strong><h2>{label}</h2><p>Factures chargées · devises séparées</p></div></Card>)}
    </MetricGroup>
    <AsyncState loading={loading} loadingLabel="Chargement de vos règlements…" className={styles.sections}>
      {!error && <Section tone="outlined" className={styles.tablePanel} aria-labelledby="payments-title">
        <h2 id="payments-title">Suivi des règlements par facture</h2>
        <TableFilters resultCount={rows.length} resultLabel={`${rows.length} facture(s)`} activeCount={Number(Boolean(search)) + Number(view !== "all")} onReset={reset} resetLabel="Réinitialiser">
          <label>Recherche<Input bare aria-label="Recherche" type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="N° de facture, logement, statut, devise…" /></label>
          <label>Afficher<Select bare aria-label="Afficher" value={view} onChange={event => { setView(event.target.value as PaymentView); setPage(1); }}><option value="all">Toutes les factures émises</option><option value="due">Soldes à suivre</option><option value="recorded">Historique renseigné</option><option value="overdue">Échéances dépassées</option></Select></label>
        </TableFilters>
        <DataTable columns={columns} rows={rows.slice((currentPage - 1) * 10, currentPage * 10)} getRowId={row => row.id} caption="Règlements renseignés sur vos factures" responsiveStrategy="cards" emptyLabel={eligible.length ? "Aucune facture ne correspond à ces filtres." : "Aucune facture émise exploitable n’a été transmise pour ce suivi."} />
        {rows.length > 10 && <div className={styles.pagination}><Button variant="ghost" size="sm" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Précédent</Button><span>Page {currentPage} / {pageCount}</span><Button variant="ghost" size="sm" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Suivant</Button></div>}
        <p>Cette vue porte sur les 200 dernières factures transmises. Les brouillons et factures annulées sont exclus. Un solde manquant reste inconnu.</p>
        <p>« Historique renseigné » présente les factures avec un montant réglé ou un statut réglé enregistré. Les montants sont cumulés par facture : le détail des versements, leur auteur et les confirmations ne sont pas disponibles ici. La date enregistrée peut correspondre au premier règlement partiel.</p>
      </Section>}
    </AsyncState>
    <section className={styles.bottomGrid} aria-label="Déclarations et contestations">
      <Card className={styles.panel} tone="outlined"><h2>Vous avez effectué un paiement ?</h2><p>Prévenez le professionnel dans la messagerie. La déclaration structurée d’un paiement effectué n’est pas encore disponible ; un message ne modifie pas le solde de votre facture.</p><ButtonLink href="/dashboard/owner/messages" variant="secondary">Ouvrir la messagerie</ButtonLink></Card>
      <Card className={styles.panel} tone="outlined"><h2>Réception du règlement</h2><p>Le professionnel destinataire doit déclarer la réception. Vous ne pouvez pas confirmer un règlement à sa place. Cette vue consulte les statuts existants ; elle ne fournit pas de confirmation indépendante.</p></Card>
      <Card className={styles.panel} tone="outlined"><h2>Une erreur à signaler ?</h2><p>Contactez le professionnel pour clarifier le montant ou le statut. Le suivi structuré des contestations de règlement reste à raccorder. Les litiges d’intervention constituent un parcours distinct.</p></Card>
    </section>
  </div>;
}
