"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, CardBody, CardHeader } from "@/components/ui";
import type { MasterPlanView } from "./masterPlan";
import type { DeveloperLogCommit } from "./developerLog";
import type { PromptDocument } from "@/features/prompt-library/types";
import { buildDailyPilot, DAILY_BRIEF_CATEGORIES, DAILY_TOOLS, suggestDailyTool, type DailyReference, type DailyTool } from "./dailyPilotModel";
import styles from "./DailyPilot.module.scss";
import { assignTask, assignmentConflicts, transitionTask, canTransition, rankRecommendations, prepareCarryOver, DAILY_PRIORITY_LABELS, type PlanningTask, type WorkDay, type PlanningActor, type PlanningPriority, type DeclaredScope, type PlanningStatus } from "./dailyPlanning";

const actors: PlanningActor[] = ["Codex", "Cline", "Ollama", "ChatGPT/Doty", "Nat"];
const statusLabels: Record<PlanningStatus, string> = { todo: "À faire", in_progress: "En cours", review: "À vérifier", completed: "Terminée", blocked: "Bloquée", deferred: "Reportée", cancelled: "Annulée" };

export type DailyPilotData = {
  plan: MasterPlanView;
  commits: DeveloperLogCommit[];
  reference: DailyReference;
  prompts: PromptDocument[] | null;
};
type Props = DailyPilotData & {
  compact?: boolean;
  showLaunchBadge?: boolean;
  onOpen: (target: "masterPlan" | "journal" | "features") => void;
};

export function DailyPilot({ plan, commits, reference, prompts, onOpen, compact = false, showLaunchBadge = true }: Props) {
  const daily = buildDailyPilot(plan, commits, reference.observedAt);
  const [tools, setTools] = useState<Record<string, DailyTool>>({});
  const [tasks, setTasks] = useState<PlanningTask[]>([]);
  const [day, setDay] = useState<WorkDay>(() => ({ date: daily.today, timeZone: "Europe/Paris", entries: [], carryHistory: [], summary: null }));
  const [error, setError] = useState("");
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [showCarry, setShowCarry] = useState(false);
  const [sharedStatus, setSharedStatus] = useState<"idle" | "loading" | "unavailable" | "denied" | "error">("idle");
  const checkSharedPlanning = async () => {
    setSharedStatus("loading");
    try {
      const response = await fetch("/api/admin/daily-pilotage", { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (response.status === 401 || response.status === 403) setSharedStatus("denied");
      else if (response.status === 503) setSharedStatus("unavailable");
      else setSharedStatus("error");
    } catch {
      setSharedStatus("error");
    }
  };
  const completedRefs = daily.valid ? plan.registryItems.filter(item => item.status === "COMPLETED").flatMap(item => [item.id, item.trackingId]) : [];
  for (const entry of day.entries) if (entry.status === "completed") {
    completedRefs.push(entry.taskId);
    const ref = tasks.find(task => task.id === entry.taskId)?.masterPlanRef;
    if (ref) completedRefs.push(ref);
  }
  const ranked = rankRecommendations(tasks, completedRefs);
  const perform = (operation: () => void) => {
    try { operation(); setError(""); } catch (failure) { setError(failure instanceof Error ? failure.message : "Action impossible."); }
  };
  const selectTask = (task: PlanningTask) => {
    if (tasks.some(current => current.id === task.id)) return;
    setTasks(current => [...current, task]);
    setDay(current => ({ ...current, entries: [...current.entries, { taskId: task.id, status: "todo", scopes: [], assignments: [], tests: [], commits: [], notes: [] }] }));
    setError("");
  };
  const carry = showCarry && weekdays.length ? prepareCarryOver(day, { weekdays, includedDates: [], excludedDates: [] }) : null;
  const openDisclosure = (id: string) => {
    const element = document.getElementById(id);
    if (element instanceof HTMLDetailsElement) element.open = true;
    element?.scrollIntoView({ block: "start" });
  };
  const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeZone: "Europe/Paris" }).format(new Date(reference.observedAt));
  const renderMission = (item: typeof daily.priorities[number]) => {
    const suggestion = suggestDailyTool(item);
    return <li key={item.id}>
      <p className={styles.meta}>{item.id} · {item.priorityLabel} · {item.statusLabel}</p>
      <h4>{item.title}</h4><p className={compact ? styles.nextAction : undefined}>{item.nextAction || "Prochaine action non renseignée."}</p>
      {(["P0", "P1", "P2", "P3"] as string[]).includes(item.priority) ? <Button variant="secondary" disabled={tasks.some(task => task.id === item.id)} onClick={() => selectTask({ id: item.id, title: item.title, origin: "master_plan", masterPlanRef: item.id, priority: item.priority as PlanningPriority, dependencies: item.dependencies, scopes: [] })}>{tasks.some(task => task.id === item.id) ? "Déjà sélectionnée" : `Sélectionner ${item.id}`}</Button> : <p>Priorité hors P0–P3 : sélection locale indisponible.</p>}
      <details open={!compact}><summary>Détails et outil proposé · {tools[item.id] ?? suggestion.tool}</summary>
        <p>{item.nextAction}</p>
        {item.blocker ? <p><strong>Blocage :</strong> {item.blocker}</p> : null}
        <p>Dépendances : {item.dependencies.length ? item.dependencies.join(", ") : "aucune renseignée"}. Révision documentaire : {item.updatedAt}.</p>
        <label>Outil proposé pour {item.id}
          <select aria-label={`Outil proposé pour ${item.id}`} value={tools[item.id] ?? suggestion.tool} onChange={event => setTools(current => ({ ...current, [item.id]: event.target.value as DailyTool }))}>{DAILY_TOOLS.map(tool => <option key={tool}>{tool}</option>)}</select>
        </label>
        <p className={styles.meta}>{suggestion.reason} Suggestion uniquement ; aucun outil en activité attesté.</p>
      </details>
    </li>;
  };
  return <section className={`${styles.shell} ${compact ? styles.compact : ""}`} aria-labelledby="daily-pilot-title">
    <header className={styles.hero}>
      <p className={styles.eyebrow}>Votre point de départ · {date}</p>
      <h2 id="daily-pilot-title">Aujourd’hui, sur PlanetLS</h2>
      {!compact ? <p>Les priorités du Master Plan, les preuves disponibles et la prochaine action à décider.</p> : null}
      {showLaunchBadge ? <Badge>NO-GO bêta</Badge> : null}
      <p><strong>S0 et SEC-MFA-01C : Partiel · P0 Critique.</strong> {compact ? "Lancement bloqué : restauration réelle et MFA à qualifier." : "Restauration réelle et MFA Administration restent à qualifier selon le Master Plan. Aucun indicateur de cette vue ne vaut autorisation de lancement."}</p>
    </header>
    <nav className={styles.actions} aria-label="Ressources du pilotage quotidien">
      <Button variant="secondary" onClick={() => onOpen("masterPlan")}>Master Plan</Button>
      <Button variant="secondary" onClick={() => onOpen("journal")}>Journal existant</Button>
      <Button variant="secondary" onClick={() => onOpen("features")}>Avancement des espaces</Button>
      <Link href="/dashboard/admin/pilotage">Pilotage et stratégies</Link>
      <a href="#daily-prompts" onClick={event => { event.preventDefault(); openDisclosure("daily-prompts"); }}>Bibliothèque de prompts</a>
      <a href="#daily-configurations" onClick={event => { event.preventDefault(); openDisclosure("daily-configurations"); }}>Configurations et lancement</a>
    </nav>
    <Card><CardHeader><h3>Planning sélectionné pour aujourd’hui</h3></CardHeader><CardBody>
      <Button type="button" variant="secondary" disabled={sharedStatus === "loading"} onClick={checkSharedPlanning}>Vérifier l’accès au planning partagé</Button>
      <p role="status">
        {sharedStatus === "loading" ? "Vérification de l’accès en cours…"
          : sharedStatus === "denied" ? "Accès au planning partagé refusé. Une session Administration avec MFA est requise."
          : sharedStatus === "unavailable" ? "Planning partagé indisponible. Le stockage et les accès doivent encore être qualifiés."
          : sharedStatus === "error" ? "Impossible de vérifier l’accès au planning partagé. Vous pouvez réessayer."
          : "Le raccordement du planning partagé est en préparation."}
      </p>
      <p><strong>Aperçu local temporaire · {day.date} · Europe/Paris</strong></p>
      <p>Aucun planning partagé disponible. Données en mémoire uniquement : perdues au rechargement, en quittant cette vue ou à la fermeture. Aucune synchronisation entre comptes, onglets ou postes. Ne saisissez aucune donnée sensible.</p>
      <p>Le statut quotidien ne modifie jamais le statut officiel du Master Plan. Aucun agent externe n’est lancé ou surveillé ; seuls les périmètres déclarés sont comparés.</p>
      <p role="status" aria-live="polite">{day.entries.length} tâche(s) sélectionnée(s) · {day.entries.filter(entry => entry.status === "completed").length} terminée(s) · {day.entries.filter(entry => entry.status === "in_progress").length} en cours · {day.entries.filter(entry => entry.status === "blocked").length} bloquée(s)</p>
      {error ? <p role="alert">{error}</p> : null}
      <form className={styles.planningForm} onSubmit={event => {
        event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
        const title = String(data.get("title") ?? "").trim();
        if (!title) { setError("Titre personnel requis."); return; }
        selectTask({ id: `personal-${crypto.randomUUID()}`, title, origin: "personal", priority: String(data.get("priority")) as PlanningPriority, dependencies: [], scopes: [] }); form.reset();
      }}>
        <label>Tâche personnelle<input name="title" required maxLength={200} /></label>
        <label>Priorité personnelle<select name="priority" defaultValue="P2">{Object.entries(DAILY_PRIORITY_LABELS).map(([key, label]) => <option key={key} value={key}>{key} · {label}</option>)}</select></label>
        <Button type="submit" variant="secondary">Ajouter la tâche personnelle</Button>
      </form>
      {!tasks.length ? <p>Aucune tâche sélectionnée. Choisissez une recommandation ci-dessous ou ajoutez une tâche personnelle.</p> : null}
      <ol className={styles.list}>{ranked.map(({ task, blockedBy }) => {
        const entry = day.entries.find(item => item.taskId === task.id)!;
        const official = task.masterPlanRef ? plan.registryItems.find(item => item.id === task.id) : null;
        const dependencyBlocked = blockedBy.length > 0 || Boolean(official?.blocker);
        return <li key={task.id}>
          <h4>{task.title}</h4><p>{task.priority} · {DAILY_PRIORITY_LABELS[task.priority]} · {task.origin === "personal" ? "Tâche personnelle hors Master Plan" : `Référence Master Plan : ${task.masterPlanRef}`}</p>
          {official ? <p>Statut officiel : {official.statusLabel} (inchangé)</p> : null}
          <p>Statut quotidien : <strong>{statusLabels[entry.status]}</strong> · Affectation : {entry.actor ?? "Non affectée"}</p>
          <p>Dépendances : {task.dependencies.join(", ") || "aucune déclarée"}. {blockedBy.length ? `Dépendances non terminées ou inconnues : ${blockedBy.join(", ")}. Activation bloquée.` : ""}</p>
          {official?.blocker ? <p>Blocage officiel : {official.blocker}. Activation bloquée.</p> : null}
          {entry.blockedReason ? <p>Motif local : {entry.blockedReason}</p> : null}
          <form className={styles.planningForm} aria-label={`Affectation de ${task.title}`} onSubmit={event => {
            event.preventDefault(); const data = new FormData(event.currentTarget);
            perform(() => {
              const scopes: DeclaredScope[] = String(data.get("scopes") ?? "").split("\n").map(line => line.trim()).filter(Boolean).map(line => ({ kind: line.endsWith("/") || line.endsWith("\\") ? "directory" : "file", path: line }));
              const conflicts = assignmentConflicts(day, { ...entry, scopes, actor: String(data.get("actor")) as PlanningActor, status: "in_progress" });
              if (conflicts.length) throw new Error(`Affectation incompatible avec : ${conflicts.map(id => tasks.find(task => task.id === id)?.title ?? id).join(", ")}.`);
              setDay(assignTask(day, task.id, String(data.get("actor")) as PlanningActor, scopes, "Nat", new Date().toISOString()));
            });
          }}>
            <label>Agent ou personne<select name="actor" defaultValue={entry.actor ?? "Nat"}>{actors.map(actor => <option key={actor}>{actor}</option>)}</select></label>
            <label>Périmètres déclarés<textarea name="scopes" rows={3} defaultValue={entry.scopes.map(scope => scope.path + (scope.kind === "directory" ? "/" : "")).join("\n")} placeholder={"src/composant.tsx\nsrc/dossier/"} /></label>
            <p className={styles.meta}>Un chemin relatif par ligne ; terminer un dossier par /. Sans périmètre, aucun contrôle de conflit fiable. Globs interdits.</p>
            <Button type="submit" variant="secondary" disabled={["completed", "cancelled", "deferred"].includes(entry.status)}>Appliquer l’affectation</Button>
          </form>
          <form className={styles.planningForm} aria-label={`Statut de ${task.title}`} onSubmit={event => {
            event.preventDefault(); const data = new FormData(event.currentTarget);
            perform(() => {
              const status = String(data.get("status")) as PlanningStatus;
              if ((status === "in_progress" || status === "review" || status === "completed") && dependencyBlocked) throw new Error("Activation ou clôture refusée : dépendance ou blocage officiel non résolu.");
              const conflicts = assignmentConflicts(day, { ...entry, status });
              if (conflicts.length) throw new Error(`Activation incompatible avec : ${conflicts.map(id => tasks.find(task => task.id === id)?.title ?? id).join(", ")}.`);
              setDay(transitionTask(day, task.id, status, String(data.get("reason") ?? "")));
            });
          }}>
            <label>Nouveau statut quotidien<select name="status" defaultValue=""><option value="" disabled>Choisir une transition</option>{(Object.keys(statusLabels) as PlanningStatus[]).filter(status => canTransition(entry.status, status)).map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}</select></label>
            <label>Motif de blocage<input name="reason" maxLength={500} /></label>
            <Button type="submit" variant="secondary" disabled={!Object.keys(statusLabels).some(status => canTransition(entry.status, status as PlanningStatus))}>Appliquer le statut</Button>
          </form>
        </li>;
      })}</ol>
      <details><summary>Aperçu du report au prochain jour de travail</summary>
        <fieldset><legend>Jours de travail (tous sélectionnés par défaut, à adapter)</legend>{["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"].map((label, index) => <label key={label} className={styles.workday}><input type="checkbox" checked={weekdays.includes(index)} onChange={event => setWeekdays(current => event.target.checked ? [...current, index] : current.filter(value => value !== index))} />{label}</label>)}</fieldset>
        <Button variant="secondary" disabled={!weekdays.length} onClick={() => setShowCarry(true)}>Prévisualiser le report</Button>
        {!weekdays.length ? <p>Choisissez au moins un jour de travail.</p> : null}
        {carry ? <div role="status"><p>Simulation vers le {carry.date} : {carry.entries.length} tâche(s) inachevée(s).</p><ul>{carry.entries.map(entry => <li key={entry.taskId}>{tasks.find(task => task.id === entry.taskId)?.title} · {statusLabels[entry.status]}</li>)}</ul></div> : null}
        <p>Aucun report automatique persistant. La journée actuelle reste inchangée et cet aperçu ne crée pas de planning sauvegardé.</p>
      </details>
    </CardBody></Card>
    <div className={styles.grid}>
      <Card><CardHeader><h3>Priorités recommandées par le registre officiel</h3></CardHeader><CardBody>
        <p className={styles.meta}>{compact ? "Registre officiel · priorité décroissante · sélection du jour à valider. Les fiches peuvent être anciennes." : "Source : registre structuré du Master Plan. Ordre par priorité ; sélection à valider selon les dépendances, sans planification automatique. Certaines fiches sont anciennes : leur date de révision ne constitue pas une preuve d’exécution récente."}</p>
        {!daily.valid ? <p role="alert">Registre indisponible ou invalide : aucune mission déduite des archives.</p> : daily.priorities.length === 0 ? <p>Aucune mission ouverte disponible dans le registre.</p> : <>
          <ol className={styles.list}>{daily.priorities.slice(0, compact ? 3 : 6).map(renderMission)}</ol>
          {compact && daily.priorities.length > 3 ? <details><summary>Autres priorités du registre</summary><ol start={4} className={styles.list}>{daily.priorities.slice(3).map(renderMission)}</ol></details> : null}
        </>}
        <p className={styles.meta}>Choix d’outils temporaires, non enregistrés ; aucune activité d’agent attestée. Planning partagé non disponible.</p>
        {!compact ? <Button variant="secondary" onClick={() => onOpen("masterPlan")}>Voir toutes les missions restantes</Button> : null}
        {daily.valid ? <p>{daily.remainingCount} entrées ouvertes du registre, sans mesure de progression fonctionnelle.</p> : null}
      </CardBody></Card>
      <div className={styles.stack}>
        <Card><CardHeader><h3>Missions en cours</h3></CardHeader><CardBody><p className={styles.meta}>Statut « En cours » du registre ; aucune exécution d’outil attestée.</p>{daily.inProgress.length ? <details><summary>{daily.inProgress.length} mission(s) en cours déclarées</summary><ul className={styles.list}>{daily.inProgress.map(item => <li key={item.id}><strong>{item.id} · {item.title}</strong><p>{item.nextAction || "Prochaine action non renseignée."}</p></li>)}</ul></details> : <p>Aucune mission déclarée en cours dans le registre disponible.</p>}</CardBody></Card>
        <Card><CardHeader><h3>État technique</h3></CardHeader><CardBody>
          <div className={styles.technicalIndicators}>{["GitHub · référence locale", "Supabase · configuration", "Vercel · preuve documentaire"].map(label => <span key={label}>{label}<small>Disponibilité distante non contrôlée</small></span>)}</div>
          <details><summary>Provenance, dernier contrôle et détails</summary><dl className={styles.facts}>
            <dt>Branche observée</dt><dd>{reference.branch ?? "Indisponible"}</dd>
            <dt>Commit local</dt><dd>{reference.sha?.slice(0, 8) ?? "Indisponible"}</dd>
            <dt>Référence distante locale</dt><dd>{reference.synchronization ? `${reference.synchronization.ahead} commit(s) d’avance · ${reference.synchronization.behind} de retard` : "Indisponible"}</dd>
            <dt>Mode du lanceur</dt><dd>{reference.environment === "cloud" ? "Cloud configuré — cible staging à confirmer dans le registre" : reference.environment === "local" ? "Supabase local configuré" : "Indisponible"}</dd>
            <dt>Vercel · preuve documentaire</dt><dd className={compact ? styles.nextAction : undefined}>{daily.configurationRows.find(row => row[0] === "Déploiements automatiques Vercel")?.[7] ?? "Indisponible"}</dd>
          </dl></details>
          <p className={styles.meta}>Observation serveur : {new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" }).format(new Date(reference.observedAt))}. Aucun fetch ni contrôle distant GitHub/Vercel dans cette vue. La configuration ne prouve pas la disponibilité Supabase.</p>
        </CardBody></Card>
        <Card><CardHeader><h3>Travaux récents et journal</h3></CardHeader><CardBody>
          <p className={styles.meta}>{daily.yesterday} · Paris · cinq derniers commits seulement.</p>
          {daily.yesterdayCommits.length ? <ul>{daily.yesterdayCommits.slice(0, compact ? 2 : 5).map(commit => <li key={commit.sha}>{commit.shortSha} · {commit.subject}</li>)}</ul> : <p>Aucun commit de la veille dans cet échantillon ; bilan partagé indisponible.</p>}
          <details open={!compact}><summary>Limites du bilan et du journal</summary><p>Aucun travail non commité ni activité d’outil déduit. Conception et décisions : intégration au futur journal partagé à prévoir, sans les déduire des commits. Le journal existant comporte des contributions locales non synchronisées entre ordinateurs ; consulter le journal pour le reste des travaux.</p></details>
        </CardBody></Card>
        <Card><CardHeader><h3>Blocages critiques, décisions et rappels</h3></CardHeader><CardBody>
          <details open={!compact}><summary>{daily.blockers.length} blocage(s) et {daily.decisions.length} décision(s) dans le registre</summary>
          {daily.blockers.length ? <ul>{daily.blockers.slice(0, 4).map(item => <li key={item.id}><strong>{item.id}</strong> : {item.blocker || item.nextAction}</li>)}</ul> : <p>Aucun blocage explicite disponible dans le registre ; cela ne lève pas les prérequis P0.</p>}
          {daily.decisions.length ? <ul>{daily.decisions.slice(0, 3).map(item => <li key={item.id}>Décision : {item.title} — {item.nextAction}</li>)}</ul> : <p>Aucune décision structurée disponible. Consulter les décisions du Master Plan.</p>}
          </details><p className={styles.meta}>Rappel : vérifier les dépendances et préserver les travaux de l’autre poste. Aucun rappel personnel partagé enregistré.</p>
        </CardBody></Card>
      </div>
    </div>
    <Card><CardHeader><h3>Brief quotidien ChatGPT</h3></CardHeader><CardBody>
      <p>Brief épinglé non accessible depuis PlanetLS. Aucune actualité importée ; aucun appel IA. L’import manuel et la persistance sont prévus au prochain lot.</p>
      <details open={!compact}><summary>Les cinq catégories du brief</summary><div className={styles.brief}>{DAILY_BRIEF_CATEGORIES.map(category => <section key={category}><h4>{category}</h4><p>Aucune actualité disponible.</p></section>)}</div></details>
      <details><summary>Informations prévues pour chaque actualité</summary><p>Date, titre, résumé de 2 à 3 phrases, source et lien, intérêt pour PlanetLS, action recommandée et coût éventuel (inconnu si absent). La conversion en idée ou proposition de mission sera soumise à validation humaine, sans modification automatique du Master Plan.</p></details>
    </CardBody></Card>
    <details id="daily-prompts" open={!compact}><summary>Consulter la bibliothèque de prompts</summary><Card><CardHeader><h3>Bibliothèque de prompts existante</h3></CardHeader><CardBody>
      <p>Lecture du référentiel versionné, sans exécution, préparation sauvegardée ou appel IA.</p>
      {prompts === null ? <p>Bibliothèque indisponible.</p> : prompts.length === 0 ? <p>Aucun prompt disponible.</p> : prompts.map(prompt => <details key={prompt.metadata.id}><summary>{prompt.metadata.title} · version {prompt.metadata.version}</summary><p>{prompt.metadata.description}</p><p>Source : {prompt.path} · mise à jour : {prompt.metadata.updatedAt}</p><pre className={styles.prompt}>{prompt.promptContent}</pre></details>)}
    </CardBody></Card></details>
    <details id="daily-configurations" open={!compact}><summary>Configurations temporaires et lancement</summary><Card><CardHeader><h3>Configurations temporaires et checklist de lancement</h3></CardHeader><CardBody>
      <p>Lecture du registre unique dans le Master Plan. Preuves documentaires datées, sans vérification distante ni changement de configuration.</p>
      {daily.configurationRows.length ? <div className={styles.table} role="region" aria-label="Configurations temporaires, tableau à défilement horizontal" tabIndex={0}><table><caption>Restrictions et actions avant lancement</caption><thead><tr>{["Élément", "Constat", "Cible", "Raison", "Action", "Mission", "Validation", "Statut et preuve"].map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead><tbody>{daily.configurationRows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody></table></div> : <p>Registre des configurations indisponible.</p>}
      <details><summary>Checklist de lancement du Master Plan</summary>{daily.launchChecklist.length ? <ul>{daily.launchChecklist.map((item, index) => <li key={index}><strong>{item.checked ? "Coché dans le document" : "À vérifier"}</strong> — {item.text}</li>)}</ul> : <p>Checklist indisponible.</p>}</details>
    </CardBody></Card></details>
  </section>;
}
