import { useState } from "react";
import { SERVICE_CATEGORY_ICON_PATHS as serviceIcons } from "@/app/lib/serviceCategoryIcon";
import { ButtonLink, Button, PublicIcon } from "@/components/ui";
import { buildDeterministicSuggestions } from "./buildDeterministicSuggestions";
import s from "./Cockpit.module.scss";

export function OwnerDeterministicCopilot(props: Parameters<typeof buildDeterministicSuggestions>[0]) {
  const [ignored, setIgnored] = useState<string[]>([]);
  const hints = buildDeterministicSuggestions(props);
  const visible = hints.filter(hint => !ignored.includes(hint.href));
  return <aside className={s.copilot} aria-label="Copilote PlanetLS">
    <PublicIcon src={serviceIcons.message} size={23} />
    <strong>Copilote PlanetLS</strong>
    <span>Suggestions sur les éléments chargés · Validation humaine</span>
    {ignored.length > 0 && <Button variant="ghost" onClick={() => setIgnored([])}>Revoir</Button>}
    <div aria-live="polite">
      {visible.map(hint => <article key={hint.href}>
        <p>{hint.text}</p>
        <ButtonLink variant="outline" size="sm" href={hint.href}>{hint.label}</ButtonLink>
        <Button variant="ghost" size="sm" onClick={() => setIgnored(ids => [...ids, hint.href])}>Ignorer</Button>
      </article>)}
      {!visible.length && <p>{hints.length ? "Suggestions ignorées pour cette visite." : "Aucune suggestion sur les éléments chargés."}</p>}
    </div>
  </aside>;
}
