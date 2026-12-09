import { redirect } from "next/navigation";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function redirectToOwnerReservations({ searchParams }: Props) {
  const query = new URLSearchParams();
  for (const [key, values] of Object.entries(await searchParams)) {
    if (values === undefined) continue;
    for (const value of Array.isArray(values) ? values : [values]) {
      query.append(key, value);
    }
  }
  const search = query.toString();
  redirect(search ? `/dashboard/owner/reservations?${search}` : "/dashboard/owner/reservations");
}
