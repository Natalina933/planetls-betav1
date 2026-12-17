import { useRef, useState, type RefObject } from "react";
import { GripVertical } from "lucide-react";
import { Button, Checkbox, PublicIcon } from "@/components/ui";
import { available, widgets, type Widget } from "./ownerCockpit.types";
import type { CockpitControls } from "./useOwnerCockpitPreferences";
import s from "./Cockpit.module.scss";

export function OwnerWidgetCustomizer({ dialog, controls }: { dialog: RefObject<HTMLDialogElement | null>; controls: CockpitControls }) {
  const { prefs, update } = controls;
  const dragged = useRef<Widget | null>(null);
  const [notice, announce] = useState("");
  const list = prefs.order.filter(id => available(prefs.mode).includes(id));
  function move(id: Widget, target: Widget) {
    if (id === target || !list.includes(id) || !list.includes(target)) return;
    const reordered = list.filter(item => item !== id);
    reordered.splice(list.indexOf(target), 0, id);
    let i = 0;
    update({ order: prefs.order.map(item => list.includes(item) ? reordered[i++] : item) });
    announce(widgets[id] + " en position " + (list.indexOf(target) + 1));
  }
  return <dialog className={s.panel} ref={dialog} onClose={() => announce("")} aria-labelledby="custom-title">
    <h2 id="custom-title"><PublicIcon src="/icons/set-svgrepo-com.svg" size={20} /> Personnaliser mon cockpit</h2>
    <p>Glissez les blocs ou utilisez les flèches. Les trois modes partagent le filtre, l’ordre et la visibilité des blocs sur cet appareil. Alertes et actions toujours visibles.</p>
    {prefs.mode === "simple" ? <p>Choisissez Standard ou Expert pour organiser les blocs supplémentaires. Mes logements · Toujours visible.</p> :
      list.map((id, i) => <div className={s.option} key={id} draggable
        onDragStart={() => { dragged.current = id; }} onDragEnd={() => { dragged.current = null; }}
        onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (dragged.current) move(dragged.current, id); }}>
        <GripVertical size={16} aria-hidden />
        <div><Checkbox label={widgets[id]} disabled={id === "portfolio"} checked={!prefs.hidden.includes(id)}
          onChange={e => { announce(widgets[id] + (e.target.checked ? " affiché" : " masqué")); update({ hidden: e.target.checked ? prefs.hidden.filter(x => x !== id) : [...prefs.hidden, id] }); }} />
        {id === "portfolio" && <small>Toujours visible</small>}</div>
        <button aria-label={"Monter " + widgets[id]} aria-disabled={!i} onClick={() => i && move(id, list[i-1])}><PublicIcon src="/icons/less-svgrepo-com.svg" /></button>
        <button aria-label={"Descendre " + widgets[id]} aria-disabled={i === list.length-1} onClick={() => move(id, list[i+1])}><PublicIcon src="/icons/more-unfold-svgrepo-com.svg" /></button>
      </div>)}
    <p role="status">{controls.failed ? "Enregistrement local indisponible" : notice && notice + " · Enregistré sur cet appareil"}</p>
    <div className={s.controls}>
      <Button variant="ghost" onClick={() => {
        if (window.confirm("Revenir au mode Standard, afficher tous les logements et rétablir l’ordre et la visibilité des blocs des trois modes pour ce compte et ce mode de gestion sur cet appareil ? Le mémo sera conservé.")) {
          update(null);
          announce("Réglages réinitialisés");
        }
      }}>Réinitialiser</Button>
      <Button onClick={() => dialog.current?.close()}><PublicIcon src="/icons/close-svgrepo-com.svg" size={14} />Fermer</Button>
    </div>
  </dialog>;
}
