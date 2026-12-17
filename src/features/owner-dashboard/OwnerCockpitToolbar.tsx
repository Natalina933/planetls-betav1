import { useRef } from "react";
import { Button, Select, PublicIcon } from "@/components/ui";
import { modes, type Mode, type DashboardData } from "./ownerCockpit.types";
import type { CockpitControls } from "./useOwnerCockpitPreferences";
import { OwnerWidgetCustomizer } from "./OwnerWidgetCustomizer";
import s from "./Cockpit.module.scss";

export function OwnerCockpitToolbar({ controls, properties, children }: { controls: CockpitControls; properties: DashboardData["properties"]; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { prefs, update } = controls;
  return <>
    <div className={s.toolbar}>
      <div role="group" aria-label="Mode d’affichage">
        {(Object.keys(modes) as Mode[]).map(mode =>
          <button key={mode} aria-pressed={mode === prefs.mode} onClick={() => update({ mode })}>{modes[mode]}</button>)}
      </div>
      {properties.length > 0 && <Select bare aria-label="Filtrer le cockpit par logement" value={prefs.housing}
        onChange={event => update({ housing: event.target.value })}>
        <option value="">Tous les logements ({properties.length})</option>
        {properties.map(p => <option key={p.id} value={p.id}>{p.nom_logement || "Logement sans nom"}</option>)}
      </Select>}
      <Button variant="outline" onClick={() => dialog.current?.showModal()}><PublicIcon src="/icons/set-svgrepo-com.svg" /> Personnaliser</Button>
      {children}
    </div>
    {controls.failed && <p role="status">Préférences locales indisponibles. Les changements peuvent être temporaires.</p>}
    <OwnerWidgetCustomizer dialog={dialog} controls={controls} />
  </>;
}
