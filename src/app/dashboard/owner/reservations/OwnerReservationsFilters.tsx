import type { OwnerReservationsFiltersValue } from "./types";
import styles from "./OwnerReservationsFilters.module.scss";

type OwnerReservationsFiltersProps = {
  value: OwnerReservationsFiltersValue;
  properties: string[];
  onChange: (value: OwnerReservationsFiltersValue) => void;
};

const statusOptions = [
  { value: "tous", label: "Tous les statuts" },
  { value: "confirmed", label: "Confirmées" },
  { value: "pending", label: "En attente" },
  { value: "completed", label: "Complétées" },
  { value: "cancelled", label: "Annulées" },
] as const;

export default function OwnerReservationsFilters({ value, properties, onChange }: OwnerReservationsFiltersProps) {
  return (
    <section className={styles.filters} aria-label="Filtres des réservations">
      <label>
        Statut
        <select
          value={value.status}
          onChange={(event) => onChange({ ...value, status: event.target.value as OwnerReservationsFiltersValue["status"] })}
        >
          {statusOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <label>
        Logement
        <select value={value.property} onChange={(event) => onChange({ ...value, property: event.target.value })}>
          <option value="tous">Tous les logements</option>
          {properties.map((property) => (
            <option key={property} value={property}>
              {property}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}
