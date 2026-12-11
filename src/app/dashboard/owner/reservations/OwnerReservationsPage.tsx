"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useCurrentUser } from "@/app/components/hooks/useCurrentUser";
import { AsyncState } from "@/components/ui";
import OwnerReservationsFilters from "./OwnerReservationsFilters";
import OwnerReservationsList from "./OwnerReservationsList";
import type { OwnerReservationStatus, OwnerReservationListItem, OwnerReservationsFiltersValue } from "./types";
import styles from "./OwnerReservationsPage.module.scss";

type ReservationRow = {
  id: string;
  status: string | null;
  check_in_at: string | null;
  check_out_at: string | null;
  property_label: string;
  concierge_name: string;
  external_reference: string | null;
  metadata?: Record<string, unknown> | null;
};

function getReservationStatus(reservation: ReservationRow): OwnerReservationStatus {
  const status = reservation.status?.toLowerCase() ?? "pending";
  if (["confirmed", "pending", "completed", "cancelled"].includes(status)) {
    return status as OwnerReservationStatus;
  }
  return "pending";
}

function getTravelersCount(reservation: ReservationRow): number {
  if (reservation.metadata && typeof reservation.metadata === "object") {
    const meta = reservation.metadata as Record<string, unknown>;
    if (typeof meta.travelers === "number" && meta.travelers > 0) {
      return meta.travelers;
    }
  }
  return 1;
}

export default function OwnerReservationsPage() {
  const { isAuthenticated, user } = useCurrentUser();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reservations, setReservations] = useState<ReservationRow[]>([]);
  const [filters, setFilters] = useState<OwnerReservationsFiltersValue>({
    status: "tous",
    property: "tous",
  });

  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/owner/reservations");
        if (!response.ok) {
          throw new Error("Erreur lors du chargement des réservations");
        }
        const data = (await response.json()) as { reservations: ReservationRow[] };
        setReservations(data.reservations ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erreur inconnue");
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [isAuthenticated, user?.id]);

  const loadReservations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/owner/reservations");
      if (!response.ok) {
        throw new Error("Erreur lors du chargement des réservations");
      }
      const data = (await response.json()) as { reservations: ReservationRow[] };
      setReservations(data.reservations ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue");
    } finally {
      setLoading(false);
    }
  }, []);

  const properties = useMemo(() => {
    const unique = new Set(reservations.map((r) => r.property_label).filter(Boolean));
    return Array.from(unique).sort();
  }, [reservations]);

  const filtered = useMemo(() => {
    return reservations
      .map((reservation): OwnerReservationListItem => ({
        id: reservation.id,
        propertyName: reservation.property_label,
        checkInDate: reservation.check_in_at ?? "",
        checkOutDate: reservation.check_out_at ?? "",
        travelers: getTravelersCount(reservation),
        status: getReservationStatus(reservation),
        conciergeName: reservation.concierge_name,
        externalReference: reservation.external_reference ?? undefined,
      }))
      .filter((r) => filters.status === "tous" || r.status === filters.status)
      .filter((r) => filters.property === "tous" || r.propertyName === filters.property)
      .sort((a, b) => new Date(b.checkInDate).getTime() - new Date(a.checkInDate).getTime());
  }, [reservations, filters]);

  const handleRetry = () => {
    loadReservations();
  };

  return (
    <div className={styles.page}>
      <OwnerReservationsFilters value={filters} properties={properties} onChange={setFilters} />

      {error ? (
        <AsyncState
          state={{
            status: "error",
            message: error,
            action: (
              <button onClick={handleRetry} type="button">
                Réessayer
              </button>
            ),
          }}
        >
          <OwnerReservationsList reservations={filtered} />
        </AsyncState>
      ) : (
        <AsyncState loading={loading}>
          <OwnerReservationsList reservations={filtered} />
        </AsyncState>
      )}
    </div>
  );
}