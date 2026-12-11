import { Calendar, Home, Users } from "lucide-react";
import type { OwnerReservationListItem, OwnerReservationStatus } from "./types";
import styles from "./OwnerReservationRow.module.scss";

const statusLabels: Record<OwnerReservationStatus, string> = {
  confirmed: "Confirmée",
  pending: "En attente",
  completed: "Complétée",
  cancelled: "Annulée",
};

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date à confirmer";

  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatDateRange(checkIn: string, checkOut: string) {
  return `${formatDate(checkIn)} - ${formatDate(checkOut)}`;
}

type OwnerReservationRowProps = {
  reservation: OwnerReservationListItem;
};

export default function OwnerReservationRow({ reservation }: OwnerReservationRowProps) {
  return (
    <article className={styles.row}>
      <div className={styles.main}>
        <span className={`${styles.statusBadge} ${styles[reservation.status]}`}>
          {statusLabels[reservation.status]}
        </span>
        <h3>{reservation.propertyName}</h3>
        <p>
          <Home size={15} aria-hidden="true" />
          {reservation.city ? reservation.city : "Localisation à renseigner"}
        </p>
      </div>

      <div className={styles.meta}>
        <span>
          <Calendar size={15} aria-hidden="true" />
          {formatDateRange(reservation.checkInDate, reservation.checkOutDate)}
        </span>
        <span>
          <Users size={15} aria-hidden="true" />
          {reservation.travelers} voyageur{reservation.travelers > 1 ? "s" : ""}
        </span>
      </div>

      <div className={styles.concierge}>
        {reservation.conciergeName && (
          <>
            <span className={styles.label}>Conciergerie</span>
            <span>{reservation.conciergeName}</span>
          </>
        )}
        {reservation.externalReference && (
          <>
            <span className={styles.label}>Réf. externe</span>
            <span>{reservation.externalReference}</span>
          </>
        )}
      </div>
    </article>
  );
}
