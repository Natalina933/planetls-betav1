"use client";

import { useState } from "react";
import { HOUSING_PLATFORM_OPTIONS } from "@/types/housing";
import styles from "./HousingMultiChoice.module.scss";

const platformLabels = new Map([
  ["Booking", "Booking.com"],
  ["Abritel", "Abritel/Vrbo"],
  ["Direct", "Réservation directe"],
]);
const platformOptions = [
  ...HOUSING_PLATFORM_OPTIONS,
  "Leboncoin",
  "Gîtes de France",
  "Clévacances",
  "Site internet personnel",
];

type Props = {
  title: string;
  options: readonly string[];
  selected: string[];
  customLabel: string;
  disabled?: boolean;
  labels?: ReadonlyMap<string, string>;
  onChange: (selected: string[]) => void;
};

export function HousingMultiChoice({ title, options, selected, customLabel, disabled, labels, onChange }: Props) {
  const [custom, setCustom] = useState("");
  const values = [...new Set([...options, ...selected])];
  const customValue = custom.trim();

  function addCustom() {
    if (!customValue || disabled) return;
    const knownValue = options.find((value) =>
      [value, labels?.get(value)].some((label) => label?.toLocaleLowerCase("fr") === customValue.toLocaleLowerCase("fr")),
    );
    const value = knownValue ?? customValue;
    if (!selected.includes(value)) onChange([...selected, value]);
    setCustom("");
  }

  return (
    <fieldset className={styles.group} disabled={disabled}>
      <legend>{title}</legend>
      <div className={styles.choices}>
        {values.map((value) => (
          <label key={value} className={styles.choice}>
            <input type="checkbox" checked={selected.includes(value)} onChange={(event) => {
              if (!event.target.checked && !options.includes(value)) {
                event.currentTarget.closest("fieldset")?.querySelector<HTMLInputElement>('input[type="text"]')?.focus();
              }
              onChange(event.target.checked ? [...selected, value] : selected.filter((item) => item !== value));
            }} />
            <span>{labels?.get(value) ?? value}</span>
          </label>
        ))}
      </div>
      {!disabled && (
        <div className={styles.custom}>
          <label>
            <span>{customLabel}</span>
            <input type="text" value={custom} onChange={(event) => setCustom(event.target.value)} onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                addCustom();
              }
            }} />
          </label>
          <button type="button" disabled={!customValue} onClick={addCustom}>Ajouter</button>
        </div>
      )}
    </fieldset>
  );
}

type PlatformProps = {
  selected: string[];
  primary: string;
  disabled?: boolean;
  onChange: (selected: string[], primary: string) => void;
};

export function HousingPlatformChoices({ selected, primary, disabled, onChange }: PlatformProps) {
  const options = platformOptions.map((value) => {
    const label = platformLabels.get(value);
    return label && selected.includes(label) && !selected.includes(value) ? label : value;
  });

  return (
    <div className={styles.platforms}>
      <HousingMultiChoice
        title="Plateformes de diffusion"
        options={options}
        selected={selected}
        customLabel="Autre plateforme"
        disabled={disabled}
        labels={platformLabels}
        onChange={(next) => onChange(next, next.includes(primary) ? primary : "")}
      />
      <label className={styles.primary}>
        <span>Plateforme principale (facultative)</span>
        <select value={selected.includes(primary) ? primary : ""} disabled={disabled || selected.length === 0} onChange={(event) => onChange(selected, event.target.value)}>
          <option value="">Aucune</option>
          {selected.map((value) => <option key={value} value={value}>{platformLabels.get(value) ?? value}</option>)}
        </select>
      </label>
    </div>
  );
}
