import OwnerReservationRow from "./OwnerReservationRow";
import type { OwnerReservationListItem } from "./types";
import styles from "./OwnerReservationsList.module.scss";

type OwnerReservationsListProps = {
  reservations: OwnerReservationListItem[];
};

export default function OwnerReservationsList({ reservations }: OwnerReservationsListProps) {
  return (
    <section className={styles.listSection} aria-labelledby="owner-reservations-list-title">
      <div className={styles.header}>
        <div>
          <p>Suivi des séjours</p>
          <h2 id="owner-reservations-list-title">Réservations</h2>
        </div>
        <span>{reservations.length} résultat(s)</span>
      </div>

      {reservations.length > 0 ? (
        <div className={styles.list}>
          {reservations.map((reservation) => (
            <OwnerReservationRow key={reservation.id} reservation={reservation} />
          ))}
        </div>
      ) : (
        <div className={styles.emptyState}>
          <h3>Aucune réservation trouvée</h3>
          <p>Les réservations apparaissent ici une fois qu'elles sont créées et affectées à une conciergerie.</p>
        </div>
      )}
    </section>
  );
}
