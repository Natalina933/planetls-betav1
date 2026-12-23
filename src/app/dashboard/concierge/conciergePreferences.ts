import { preferenceKey } from "../../../features/shared/displayModes.ts";

export function conciergeKey(account: string | null, name: string) {
  return account?.trim() ? preferenceKey("concierge", account, name) : null;
}
