import { db } from "@/app/lib/dbServer";

export const CURRENT_PROFILE_SELECT = `
  id,
  created_at,
  updated_at,
  username,
  first_name,
  last_name,
  email,
  phone,
  avatar_url,
  image,
  additional_info,
  category,
  location,
  option,
  search_target,
  role,
  status,
  avatar_scale,
  avatar_offset_x,
  avatar_offset_y,
  avatar_rotation,
  avatar_width,
  avatar_height,
  company_name,
  legal_form,
  siret,
  siren,
  vat_number,
  street_address,
  postal_code,
  city,
  country,
  website,
  linkedin,
  facebook,
  instagram,
  insurance_number,
  insurance_company,
  service_area,
  service_mode,
  service_radius_km,
  hourly_rate,
  monthly_rate,
  availability_hours,
  emergency_service,
  certifications,
  years_experience,
  travel_fee,
  experience_level,
  iban,
  bic,
  certification_level,
  certification_date,
  certification_expires_at,
  certification_metadata,
  onboarding_complete,
  onboarding_completed_at
`;

export async function fetchCurrentProfile(userId: string) {
  const result = await db
    .from("profiles")
    .select(CURRENT_PROFILE_SELECT)
    .eq("id", userId)
    .maybeSingle();

  // Legacy staging lacks this nullable column. Retry only that exact schema
  // error, with the same server authorization, user id and safe projection.
  // RLS/permission errors and missing profiles must never trigger a fallback.
  if (result.error?.code !== "42703" ||
      !/column (?:profiles\.)?service_mode does not exist/.test(result.error.message)) {
    return result;
  }
  const legacy = await db
    .from("profiles")
    .select(CURRENT_PROFILE_SELECT.replace(/\bservice_mode,\s*/, ""))
    .eq("id", userId)
    .maybeSingle()
    .overrideTypes<Record<string, unknown> | null, { merge: false }>();
  return { ...legacy, data: legacy.data ? { ...legacy.data, service_mode: null } : null };
}
