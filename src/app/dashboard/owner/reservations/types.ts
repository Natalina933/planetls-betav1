export type OwnerReservationStatus =
  | "confirmed"
  | "pending"
  | "cancelled"
  | "completed";

export type OwnerReservationListItem = {
  id: string;
  propertyName: string;
  propertyId?: string | number;
  city?: string;
  checkInDate: string;
  checkOutDate: string;
  travelers: number;
  status: OwnerReservationStatus;
  conciergeName?: string;
  externalReference?: string;
};

export type OwnerReservationStatusFilter = "tous" | OwnerReservationStatus;

export type OwnerReservationsFiltersValue = {
  status: OwnerReservationStatusFilter;
  property: string;
};
