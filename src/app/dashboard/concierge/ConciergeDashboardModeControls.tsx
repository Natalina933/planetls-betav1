"use client";

import { useEffect } from "react";
import { displayModeOptions } from "../../../features/shared/displayModes";
import { useConciergePreferences } from "./useConciergePreferences";
import {
  CONCIERGE_DASHBOARD_MODE_CONFIG,
  CONCIERGE_OPERATING_MODE_CONFIG,
  type ConciergeContrastMode,
  type ConciergeOperatingMode,
  type ConciergeTextScale,
} from "./dashboardModes";
import styles from "./ConciergeDashboardModeControls.module.scss";

export default function ConciergeDashboardModeControls() {
  const { preferences, updatePreference } = useConciergePreferences();
  const { mode, operatingMode, textScale, contrast, showFavorites } = preferences;
  useEffect(() => {
    const { dataset } = document.body;
    dataset.conciergeDashboardMode = mode;
    dataset.conciergeOperatingMode = operatingMode;
    dataset.conciergeTextScale = textScale;
    dataset.conciergeContrast = contrast;
    return () => {
      delete dataset.conciergeDashboardMode;
      delete dataset.conciergeOperatingMode;
      delete dataset.conciergeTextScale;
      delete dataset.conciergeContrast;
    };
  }, [mode, operatingMode, textScale, contrast]);

  const operatingModeOptions: ConciergeOperatingMode[] = ["airbnb_cohost", "conciergerie", "provider", "mixed"];
  const textOptions: Array<{ value: ConciergeTextScale; label: string }> = [
    { value: "normal", label: "A" },
    { value: "large", label: "A+" },
  ];
  const contrastOptions: Array<{ value: ConciergeContrastMode; label: string }> = [
    { value: "standard", label: "Standard" },
    { value: "high", label: "Contraste" },
  ];

  return (
    <section className={styles.controls} aria-label="Préférences du dashboard">
      <div className={styles.modeGroup} role="group" aria-label="Mode d'affichage">
        {displayModeOptions.map((mode) => (
          <button
            key={mode}
            type="button"
            className={preferences.mode === mode ? styles.activeButton : styles.button}
            onClick={() => updatePreference("mode", mode)}
            aria-pressed={preferences.mode === mode}
          >
            <strong>{CONCIERGE_DASHBOARD_MODE_CONFIG[mode].label}</strong>
            <span>{CONCIERGE_DASHBOARD_MODE_CONFIG[mode].description}</span>
          </button>
        ))}
      </div>

      <div className={styles.operatingGroup} role="group" aria-label="Mode métier">
        {operatingModeOptions.map((operatingMode) => (
          <button
            key={operatingMode}
            type="button"
            className={preferences.operatingMode === operatingMode ? styles.activeOperatingButton : styles.operatingButton}
            onClick={() => updatePreference("operatingMode", operatingMode)}
            aria-pressed={preferences.operatingMode === operatingMode}
          >
            <strong>{CONCIERGE_OPERATING_MODE_CONFIG[operatingMode].label}</strong>
            <span>{CONCIERGE_OPERATING_MODE_CONFIG[operatingMode].description}</span>
          </button>
        ))}
      </div>
      <label className={styles.favoritePreference}>
        <input
          type="checkbox"
          checked={showFavorites}
          onChange={event => updatePreference("showFavorites", event.currentTarget.checked)}
        />
        <span>
          <strong>Afficher mes favoris dans la sidebar</strong>
          <small>Les favoris restent enregistrés si vous masquez cette section.</small>
        </span>
      </label>
      <div className={styles.accessibilityGroup} aria-label="Accessibilité">
        <div role="group" aria-label="Taille du texte">
          {textOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={preferences.textScale === option.value ? styles.smallActive : styles.smallButton}
              onClick={() => updatePreference("textScale", option.value)}
              aria-pressed={preferences.textScale === option.value}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div role="group" aria-label="Contraste">
          {contrastOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={preferences.contrast === option.value ? styles.smallActive : styles.smallButton}
              onClick={() => updatePreference("contrast", option.value)}
              aria-pressed={preferences.contrast === option.value}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}


