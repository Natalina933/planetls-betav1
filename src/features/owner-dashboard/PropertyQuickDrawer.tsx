import Image from "next/image";
import { SERVICE_CATEGORY_ICON_PATHS as serviceIcons } from "@/app/lib/serviceCategoryIcon";
import { useEffect, useRef, type ReactNode } from "react";
import { Button, ButtonLink, PublicIcon } from "@/components/ui";
import s from "./Cockpit.module.scss";

export type PropertySummary = {
  id: number; name: string; city: string; status: string; next: string;
  stayId?: string; interventionId?: string;
  photo?: string; capacity?: number; rooms?: number; surface?: number; equipmentProvided: boolean;
  missions: string; equipment: ReactNode[]; stock: string; linen: string;
};

export function PropertyQuickDrawer({ summary, close, partners }: { partners?: string[] | null; summary: PropertySummary; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("button")?.focus();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);
  return <dialog ref={ref} className={s.drawer} aria-labelledby="property-summary-title"
    onKeyDown={event => {
      if (event.key !== "Tab") return;
      const first = event.currentTarget.querySelector("button");
      const last = event.currentTarget.querySelector<HTMLAnchorElement>("a:last-of-type");
      if (event.shiftKey && event.target === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && event.target === last) { event.preventDefault(); first?.focus(); }
    }}
    onCancel={e => { e.preventDefault(); close(); }}>
    <div className={s.controls}>
      <strong><PublicIcon src={serviceIcons.home} /> Fiche express</strong>
      <Button variant="outline" onClick={close}><PublicIcon src="/icons/close-svgrepo-com.svg" size={14} />Fermer</Button>
    </div>
    {summary.photo && <Image src={summary.photo} alt="" width={400} height={160} unoptimized />}
    <h2 id="property-summary-title">{summary.name}</h2>
    <p>{summary.city} · {summary.status}</p>
    <dl className={s.facts}>
      {([["Capacité", summary.capacity, " pers."], ["Chambres", summary.rooms, ""], ["Surface", summary.surface, " m²"]] as const)
        .map(([label, value, unit]) => <div key={label}><dt>{label}</dt><dd>{value == null ? "Non renseigné" :
          Number.isFinite(value) && value >= 0 ? value + unit : "À vérifier"}</dd></div>)}
    </dl>
    <dl className={s.details}>
      <dt><PublicIcon src="/icons/calendar-svgrepo-com.svg" /> Prochain séjour chargé</dt><dd>{summary.next}</dd>
      <dt><PublicIcon src={serviceIcons.hammer} /> Interventions chargées</dt><dd>{summary.missions}</dd>
      <dt><PublicIcon src={serviceIcons.users} /> Collaborations actives</dt><dd>{partners === undefined ? "Chargement…" : partners === null ? "Indisponibles" : partners.join(" · ") || "Aucune collaboration active"}</dd>
      <dt><PublicIcon src={serviceIcons.comfort} /> Équipements reconnus</dt><dd>{summary.equipment.length ? summary.equipment : (summary.equipmentProvided ? "Aucun équipement reconnu" : "Non renseigné")}</dd>
      <dt><PublicIcon src={serviceIcons.shopping} /> Stocks et consommables</dt><dd>{summary.stock}</dd>
      <dt><PublicIcon src={serviceIcons.shirt} /> Linge</dt><dd>{summary.linen}</dd>
      <dt><PublicIcon src="/icons/learn-svgrepo-com.svg" /> Welcome</dt><dd>Données indisponibles</dd>
    </dl>
    <ButtonLink variant="ghost" href="/dashboard/owner/planning">Planning</ButtonLink>
    <ButtonLink variant="ghost" href="/dashboard/owner/missions">Missions</ButtonLink>
    {summary.stayId && <ButtonLink variant="ghost" href={`/dashboard/owner/missions/${summary.stayId}`}>Voir le séjour</ButtonLink>}
    {summary.interventionId && <ButtonLink variant="ghost" href={`/dashboard/owner/missions/${summary.interventionId}`}>Voir l’intervention</ButtonLink>}
    <ButtonLink className={s.record} href={`/dashboard/owner/logements/${summary.id}`}>Ouvrir le dossier complet</ButtonLink>
  </dialog>;
}
