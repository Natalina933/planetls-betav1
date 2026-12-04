"use client";

import { useEffect, useRef, useState } from "react";
import { FiEdit3 } from "react-icons/fi";
import type { DraftSuggestionInput, DraftSuggestionResult } from "@/server/messaging/draftSuggestion";
import { DraftSuggestionError, fetchDraftSuggestion } from "./messagesClient";
import { MESSAGE_MAX_LENGTH } from "./messagesState";
import styles from "./MessagesPage.module.scss";

const actions = {
  reply: "Générer une réponse",
  rewrite: "Reformuler",
  correct: "Corriger",
  translate: "Traduire",
  shorten: "Raccourcir",
  expand: "Développer",
} satisfies Record<DraftSuggestionInput["action"], string>;

const warningLabels = {
  context_unavailable: "Le contexte métier est indisponible. Vérifiez les informations avant l’envoi.",
  simulation_example: "Cet exemple simulé ne constitue pas un traitement réel de votre texte.",
} satisfies Record<DraftSuggestionResult["warnings"][number], string>;

const pilotUiEnabled = process.env.NEXT_PUBLIC_PLANETLS_AI_PILOT_UI === "true";

type Props = {
  conversationId: string;
  draftText: string;
  draftVersion: number;
  onInsert: (text: string, version: number) => void;
};

/** Le composeur remonte ce composant à chaque changement de fil ou de session. */
export function DraftAssistant({ conversationId, draftText, draftVersion, onInsert }: Props) {
  const [tone, setTone] = useState<DraftSuggestionInput["tone"]>("professional");
  const [language, setLanguage] = useState<DraftSuggestionInput["targetLanguage"]>("fr");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<DraftSuggestionResult | null>(null);
  const [editedText, setEditedText] = useState("");
  const [confirmationVersion, setConfirmationVersion] = useState<number | null>(null);
  const pendingRequest = useRef<{ controller: AbortController; timeout: number } | null>(null);
  const summaryRef = useRef<HTMLElement>(null);

  useEffect(() => () => {
    const request = pendingRequest.current;
    pendingRequest.current = null;
    if (request) {
      window.clearTimeout(request.timeout);
      request.controller.abort();
    }
  }, []);

  const exceedsLimit = draftText.length > MESSAGE_MAX_LENGTH;
  const draftChanged = suggestion !== null && suggestion.draftVersion !== draftVersion;
  const confirming = draftChanged && confirmationVersion === draftVersion;
  const canInsert = Boolean(editedText.trim()) && editedText.length <= MESSAGE_MAX_LENGTH;

  async function generate(action: DraftSuggestionInput["action"]) {
    if (pendingRequest.current || exceedsLimit || (action !== "reply" && !draftText.trim())) return;
    const controller = new AbortController();
    const request = {
      controller,
      timeout: window.setTimeout(() => {
        if (pendingRequest.current !== request) return;
        pendingRequest.current = null;
        controller.abort();
        setError("Le délai de génération a été dépassé.");
        setLoading(false);
      }, pilotUiEnabled ? 20000 : 5000),
    };
    pendingRequest.current = request;
    setLoading(true);
    setError(null);
    setSuggestion(null);
    setConfirmationVersion(null);
    try {
      const result = await fetchDraftSuggestion({
        conversationId,
        requestId: crypto.randomUUID(),
        draftVersion,
        action,
        text: draftText,
        tone,
        targetLanguage: language,
      }, controller.signal);
      if (pendingRequest.current !== request) return;
      controller.signal.throwIfAborted();
      setSuggestion(result);
      setEditedText(result.text);
    } catch (reason) {
      if (pendingRequest.current !== request) return;
      setError(reason instanceof DraftSuggestionError ? reason.message : "Impossible de générer une suggestion. Réessayez.");
    } finally {
      window.clearTimeout(request.timeout);
      if (pendingRequest.current === request) {
        pendingRequest.current = null;
        setLoading(false);
      }
    }
  }

  function dismiss() {
    setSuggestion(null);
    setEditedText("");
    setConfirmationVersion(null);
  }

  function insert() {
    if (!suggestion || !canInsert) return;
    if (draftChanged && !confirming) {
      setConfirmationVersion(draftVersion);
      return;
    }
    onInsert(editedText, draftVersion);
    dismiss();
  }

  return (
    <details className={styles.assistant}>
      <summary ref={summaryRef}><FiEdit3 aria-hidden="true" /> Assistance à la rédaction</summary>
      <div className={styles.assistantBody}>
        {pilotUiEnabled && (
          <p>Pour la rédaction assistée, le fournisseur IA peut recevoir votre brouillon ou des extraits récents du fil. Retirez les données sensibles de votre brouillon avant de le soumettre.</p>
        )}
        <div className={styles.assistantControls}>
          <label>
            Ton
            <select value={tone} onChange={event => setTone(event.target.value as typeof tone)}>
              <option value="neutral">Neutre</option>
              <option value="professional">Professionnel</option>
              <option value="friendly">Chaleureux</option>
              <option value="reassuring">Rassurant</option>
            </select>
          </label>
          <label>
            Langue de la suggestion
            <select value={language} onChange={event => setLanguage(event.target.value as typeof language)}>
              <option value="fr">Français</option>
              <option value="en">Anglais</option>
            </select>
          </label>
        </div>
        <div className={styles.assistantActions}>
          {Object.entries(actions).map(([action, label]) => (
            <button type="button" key={action} aria-disabled={loading || undefined}
              disabled={exceedsLimit || (action !== "reply" && !draftText.trim())}
              onClick={() => void generate(action as DraftSuggestionInput["action"])}>
              {label}
            </button>
          ))}
        </div>
        {loading && <p role="status">Génération de la suggestion en cours…</p>}
        {error && <p role="alert">{error}</p>}
        {suggestion && (
          <div className={styles.assistantPreview}>
            <p role="status"><strong>{suggestion.simulated ? "Suggestion simulée" : "Suggestion IA à relire"}</strong></p>
            {suggestion.warnings.length > 0 && <ul>
              {suggestion.warnings.map(warning => <li key={warning}>{warningLabels[warning]}</li>)}
            </ul>}
            <label>
              Modifier la suggestion
              <textarea value={editedText} maxLength={MESSAGE_MAX_LENGTH}
                onChange={event => setEditedText(event.target.value)} />
            </label>
            {draftChanged && <p role="status">
              {confirming
                ? "Confirmez le remplacement de votre brouillon actuel."
                : "Votre brouillon a changé depuis la demande."}
            </p>}
            <div className={styles.assistantActions}>
              <button type="button" disabled={!canInsert} onClick={insert}>
                {confirming ? "Confirmer le remplacement du brouillon" : "Insérer dans le brouillon"}
              </button>
              <button type="button" onClick={() => { dismiss(); summaryRef.current?.focus(); }}>Ignorer la suggestion</button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
