import "server-only";

/** Whether administrative access may rely on current role alone. */
export function getAdminMfaPolicy(): "off" | "local-pilot" | "unavailable" {
  const required = process.env.PLANETLS_ADMIN_MFA_REQUIRED;
  const mode = process.env.PLANETLS_ADMIN_MFA;

  if (required !== undefined && required !== "false" && required !== "true") return "unavailable";
  if (mode === "local-pilot") return mode;
  return required === "true" || mode ? "unavailable" : "off";
}
