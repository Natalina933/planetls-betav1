"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { FiBookOpen, FiPlus, FiSearch } from "react-icons/fi";
import { createDemoBook, demoHomes, demoSections, filterDemoBooks, loadDemoBooks, makeDemoDraft, statusLabels, type DemoBook, type DemoScenario } from "./demoModel";
import styles from "./WelcomeDemo.module.scss";

export default function WelcomeDemo({ scenario }: { scenario: DemoScenario }) {
  const [books, setBooks] = useState<DemoBook[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<keyof typeof statusLabels | "all">("all");
  const [step, setStep] = useState(0);
  const [housing, setHousing] = useState(0);
  const [title, setTitle] = useState("");
  const [bilingual, setBilingual] = useState(false);
  const [english, setEnglish] = useState("");
  const [color, setColor] = useState("#77512d");
  const [kinds, setKinds] = useState(["welcome", "arrival"]);
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<DemoBook | null>(null);
  const homes = scenario === "sans-logement" ? [] : demoHomes;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setBooks(loadDemoBooks(scenario));
      } catch {
        setError(true);
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [retry, scenario]);

  const count = books?.filter(book => book.status !== "archived").length ?? 0;
  const visible = filterDemoBooks(books ?? [], query, status);
  const canCreate = Boolean(books && !error && homes.length && count === 0);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1) {
      if (homes.some(home => home.id === housing) && title.trim() && (!bilingual || english.trim())) setStep(2);
      return;
    }
    const draft = makeDemoDraft(title, bilingual ? english : "", color, kinds);
    const created = books && draft.success ? createDemoBook(books, homes, housing, draft.data) : null;
    if (!created) {
      setMessage("Création indisponible. Vérifiez le logement, le titre et le quota de démonstration.");
      return;
    }
    setBooks([created, ...(books ?? [])]);
    setQuery("");
    setStatus("all");
    setStep(0);
    setMessage("Brouillon créé pour cette démonstration.");
  }

  return <main className={styles.page}>
    <header className={styles.header}>
      <div><p className={styles.brand}><FiBookOpen aria-hidden /> PlanetLS Welcome</p>
        <h1>Mes livrets d’accueil</h1>
        <p>Préparez les informations qui accompagnent vos voyageurs pendant leur séjour.</p></div>
      <button className={styles.primary} type="button" disabled={!canCreate} onClick={() => {
        setHousing(0); setTitle(""); setEnglish(""); setBilingual(false);
        setKinds(["welcome", "arrival"]); setColor("#77512d"); setMessage(""); setStep(1);
      }}><FiPlus aria-hidden /> Créer un livret</button>
    </header>
    <p className={styles.notice}><strong>Mode démonstration.</strong> Logements et livrets fictifs. Les modifications sont perdues au rechargement. La publication réelle et le partage sont indisponibles.</p>
    {books && <p className={styles.quota}>Offre gratuite · {count} / 1 livret utilisé {count >= 1 && <strong>· Limite atteinte</strong>}</p>}
    {message && <p role="status">{message}</p>}
    {step > 0 && <form className={styles.form} onSubmit={submit} aria-labelledby="create-welcome-title">
      <h2 id="create-welcome-title">Créer un livret</h2>
      {step === 1 ? <fieldset><legend>Logement, titre et langues</legend>
        <label>Logement <select required value={housing || ""} onChange={event => setHousing(Number(event.target.value))}>
          <option value="">Choisir un logement</option>{homes.map(home => <option key={home.id} value={home.id}>{home.name}</option>)}
        </select></label>
        <label>Titre en français <input required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label className={styles.check}><input type="checkbox" checked={bilingual} onChange={event => setBilingual(event.target.checked)} /> Ajouter l’anglais</label>
        {bilingual && <label>Titre en anglais <input required maxLength={120} value={english} onChange={event => setEnglish(event.target.value)} /></label>}
        <p>Création manuelle. La création assistée par IA est prévue.</p>
      </fieldset> : <fieldset><legend>Identité visuelle et rubriques</legend>
        <label>Couleur principale <input type="color" value={color} onChange={event => setColor(event.target.value)} /></label>
        {demoSections.map(section => <label key={section.kind} className={styles.check}>
          <input type="checkbox" checked={kinds.includes(section.kind)} onChange={event =>
            setKinds(event.target.checked ? [...kinds, section.kind] : kinds.filter(kind => kind !== section.kind))} /> {section.label}
        </label>)}
      </fieldset>}
      <div className={styles.actions}>
        <button type="button" onClick={() => setStep(step - 1)}>{step === 1 ? "Annuler" : "Retour"}</button>
        <button className={styles.primary} type="submit">{step === 1 ? "Suivant" : "Créer le brouillon"}</button>
      </div>
    </form>}
    {!books && !error && <p role="status">Chargement des livrets…</p>}
    {error && <div className={styles.empty}><p role="alert">Impossible de charger les livrets de démonstration.</p>
      <button type="button" onClick={() => { setError(false); setRetry(retry + 1); }}>Réessayer</button></div>}
    {books && <>
      {!homes.length && <p className={styles.notice}>Aucun logement éligible dans ce scénario.</p>}
      {books.length > 0 && <div className={styles.filters}>
        <label><span className={styles.searchLabel}><FiSearch aria-hidden /> Rechercher</span><input type="search" placeholder="Titre ou logement" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label>État <select value={status} onChange={event => setStatus(event.target.value as typeof status)}>
          <option value="all">Tous les états</option>{Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
      </div>}
      {!visible.length && <div className={styles.empty}><FiBookOpen aria-hidden /><h2>{books.length ? "Aucun résultat" : "Aucun livret"}</h2>
        <p>{books.length ? "Modifiez la recherche ou le filtre." : "Vos brouillons de démonstration apparaîtront ici."}</p></div>}
      {visible.length > 0 && <ul className={styles.grid}>{visible.map(book => {
        const home = demoHomes.find(item => item.id === book.housingId);
        const heading = book.draft.title.fr;
        return <li key={book.id} className={styles.card}>
          <div className={styles.cover}>{home && <Image src={home.cover} alt="" fill sizes="(max-width: 700px) 90vw, 360px" />}</div>
          <div className={styles.cardBody}>
            <div className={styles.meta}><span className={styles.badge}>{statusLabels[book.status]}</span><span>{book.draft.languages.join(" · ").toUpperCase()}</span></div>
            <h2>{heading}</h2><p>{home?.name}</p>
            <p className={styles.date}>Modifié le <time dateTime={book.updatedAt}>{new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(book.updatedAt))}</time></p>
            {book.hasUnpublishedChanges && <p className={styles.notice}>Brouillon non publié</p>}
            <div className={styles.actions}>
              <button type="button" aria-label={`Prévisualiser ${heading}`} onClick={() => { setPreview(book); dialog.current?.showModal(); }}>Prévisualiser</button>
              {book.status !== "archived" && <button type="button" onClick={() => {
                setBooks(books.map(item => item.id === book.id ? { ...item, status: "archived", hasUnpublishedChanges: false, updatedAt: new Date().toISOString() } : item));
                setMessage("Livret archivé dans cette démonstration.");
              }}>Archiver</button>}
            </div>
          </div>
        </li>;
      })}</ul>}
      <p className={styles.date}>À venir · Modification, duplication, publication et dépublication. La restauration reste à arbitrer.</p>
    </>}
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="welcome-preview-title">
      {preview && <><h2 id="welcome-preview-title">{preview.draft.title.fr}</h2>
        <p>Prévisualisation privée du brouillon fictif</p>
        {preview.draft.sections.map(section => <section key={section.id}><h3>{section.title.fr}</h3><p>{section.body.fr}</p></section>)}</>}
      <form method="dialog"><button type="submit">Fermer</button></form>
    </dialog>
  </main>;
}
