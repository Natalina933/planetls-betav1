"use client";

import { useEffect, useMemo, useState } from "react";
import ProviderWorkspacePage from "../../_components/ProviderWorkspacePage";
import { Alert, AsyncState, Badge, Button, ButtonLink, DataTable, Input, Select, type DataTableColumn } from "@/components/ui";
import { invoiceDate, invoiceStatusLabel } from "../../../owner/factures/invoicePresentation";
import { hasOutstandingPayment, hasRecordedPayment } from "../../../owner/reglement/paymentPresentation";
import { parseProviderInvoices, providerFinanceAmount, summarizeProviderInvoices, type ProviderFinanceInvoice } from "./providerFinance";
import styles from "./page.module.scss";

export default function ProviderFinancesOverviewPage() {
  const [invoices, setInvoices] = useState<ProviderFinanceInvoice[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [view, setView] = useState("all");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError(null);
      setInvoices(null);
      try {
        const response = await fetch("/api/invoices?limit=200", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Lecture des factures indisponible.");
        const rows = parseProviderInvoices(await response.json());
        if (!controller.signal.aborted) setInvoices(rows);
      } catch {
        if (!controller.signal.aborted) setError("Impossible de charger vos factures de prestations. Vérifiez votre connexion et vos droits, puis réessayez.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  const summary = useMemo(() => summarizeProviderInvoices(invoices), [invoices]);
  const rows = useMemo(() => summary.eligible.filter(row => {
    if (view === "recorded" && !hasRecordedPayment(row)) return false;
    if (view === "outstanding" && !hasOutstandingPayment(row)) return false;
    const term = search.trim().toLocaleLowerCase("fr-FR");
    return !term || [row.invoice_number, invoiceStatusLabel(row.status), row.currency].filter(Boolean).join(" ").toLocaleLowerCase("fr-FR").includes(term);
  }), [summary.eligible, search, view]);
  const totalText = (key: "total" | "paid") => summary.totals.length ?
    summary.totals.map(group => group[key] === null ? `Indisponible (${group.currency})` : providerFinanceAmount(group[key], group.currency)).join(" · ") : "—";
  const balanceText = summary.openTotals.length ?
    summary.openTotals.map(group => group.balance === null ? `Indisponible (${group.currency})` : providerFinanceAmount(group.balance, group.currency)).join(" · ") : "—";
  const value = (text: string) => loading ? "…" : error ? "Indisponible" : text;
  const pageCount = Math.max(1, Math.ceil(rows.length / 10));
  const currentPage = Math.min(page, pageCount);
  const columns: DataTableColumn<ProviderFinanceInvoice>[] = [
    { id: "number", label: "Facture", render: row => row.invoice_number || "Numéro non renseigné" },
    { id: "status", label: "Statut", render: row => <Badge className={styles.status} variant={row.status === "paid" ? "success" : "neutral"}>{invoiceStatusLabel(row.status)}</Badge> },
    { id: "total", label: "Montant facturé", render: row => providerFinanceAmount(row.total_amount, row.currency) },
    { id: "paid", label: "Règlement enregistré", render: row => providerFinanceAmount(row.paid_amount, row.currency) },
    { id: "balance", label: "Solde enregistré", render: row => providerFinanceAmount(row.balance_amount, row.currency) },
    { id: "due", label: "Échéance", render: row => invoiceDate(row.due_date) },
    { id: "date", label: "Date enregistrée", render: row => hasRecordedPayment(row) ? invoiceDate(row.paid_at) : "—" },
    { id: "document", label: "Document", render: row => <ButtonLink href={"/api/invoices/" + encodeURIComponent(row.id) + "/document"} target="_blank" rel="noreferrer" variant="secondary" size="sm">Consulter</ButtonLink> },
  ];

  return <ProviderWorkspacePage eyebrow="Pilotage financier" title="Suivi financier des prestations"
    description="Consultez les montants renseignés sur vos factures, séparément par devise."
    chips={["Factures de prestations", "Lecture seule", "Paiement direct"]}
    actions={[{ label: "Voir devis et factures", href: "/dashboard/provider/devis" }]}
    metrics={[
      { label: "Montants facturés", value: value(totalText("total")), hint: "Factures émises chargées · devises séparées" },
      { label: "Règlements enregistrés", value: value(totalText("paid")), hint: "Montants cumulés par facture, pas une preuve bancaire" },
      { label: "Solde des factures ouvertes", value: value(balanceText), hint: "Hors factures réglées, annulées et brouillons" },
      { label: "Factures de prestations", value: value(String(summary.eligible.length)), hint: "Dans les 200 dernières factures transmises" },
    ]}
    cards={[
      { title: "Paiement direct", text: "Le client contractuel règle directement le professionnel. PlanetLS n’encaisse aucune prestation ; aucun checkout n’est proposé." },
      { title: "Périmètre du suivi", text: "Les devis, même acceptés, et les budgets d’intervention, même terminée, ne sont pas des factures. Les abonnements PlanetLS sont exclus de ce suivi." },
      { title: "Limites", text: "Charges, revenu net et détail des versements ne sont pas disponibles. La déclaration, la réception et la contestation structurées restent à qualifier." },
    ]}>
    <div className={styles.content}>
      {error && <Alert tone="danger" title="Suivi financier indisponible" announcement="assertive"
        action={<Button variant="secondary" onClick={() => setAttempt(current => current + 1)}>Réessayer</Button>}>{error}</Alert>}
      <Alert tone="info" title="Lecture des factures uniquement">Un règlement enregistré ne constitue pas une preuve bancaire. Les totaux ne mélangent pas les devises ; un montant absent rend le total correspondant indisponible.</Alert>
      <AsyncState loading={loading} loadingLabel="Chargement des factures de prestations…">
        {!error && <div className={styles.content}>
          {summary.unknownCurrencyCount > 0 && <Alert tone="warning" title="Devise non renseignée">{summary.unknownCurrencyCount} facture(s) exclue(s) des totaux : aucune devise n’est supposée. Les lignes restent consultables.</Alert>}
          <h2>Factures et règlements enregistrés</h2>
          <div className={styles.filters}>
            <label>Rechercher<Input bare aria-label="Rechercher une facture" type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Numéro, statut, devise…" /></label>
            <label>Afficher<Select bare aria-label="Afficher les factures" value={view} onChange={event => { setView(event.target.value); setPage(1); }}>
              <option value="all">Toutes les factures émises</option><option value="outstanding">Soldes à suivre</option><option value="recorded">Historique renseigné</option>
            </Select></label>
            <Button variant="ghost" onClick={() => { setSearch(""); setView("all"); setPage(1); }}>Réinitialiser</Button>
          </div>
          <DataTable caption="Factures de prestations de l’Artisan connecté" rows={rows.slice((currentPage - 1) * 10, currentPage * 10)}
            columns={columns} getRowId={row => row.id} responsiveStrategy="cards"
            emptyLabel={summary.eligible.length ? "Aucun résultat pour ces filtres." : "Aucune facture émise exploitable n’a été transmise pour ce suivi."} />
          {rows.length > 10 && <div className={styles.pagination}><Button variant="ghost" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Précédent</Button><span>Page {currentPage} / {pageCount}</span><Button variant="ghost" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Suivant</Button></div>}
          <p>Cette vue porte sur les 200 dernières factures transmises. {summary.excludedCount} brouillon(s), facture(s) annulée(s) ou statut(s) non reconnu(s) exclus. Elle ne prouve pas l’absence d’autres sommes à suivre.</p>
          <p>L’historique renseigné regroupe les factures avec un montant réglé positif ou un statut réglé enregistré. Il ne détaille pas chaque versement ; la date peut correspondre au premier règlement partiel.</p>
        </div>}
      </AsyncState>
    </div>
  </ProviderWorkspacePage>;
}
