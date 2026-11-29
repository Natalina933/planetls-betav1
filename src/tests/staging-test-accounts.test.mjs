import assert from "node:assert/strict";
import test from "node:test";
import { assertTestIdentity } from "../../scripts/setup-staging-test-accounts.mjs";

const persona = { role: "owner", category: "proprietaire" };
const email = "fixture@example.test";
const user = { id: "fixture-id", email_confirmed_at: "2026-11-29", app_metadata: { planetls_staging_test: true, environment: "staging" } };
const profile = { id: user.id, email, role: persona.role, category: persona.category, status: "active", onboarding_complete: true };

test("provisionnement staging : accepte la reprise d'un seul compte et profil dédiés cohérents", () => {
  assert.doesNotThrow(() => assertTestIdentity(user, profile, persona, email));
  assert.doesNotThrow(() => assertTestIdentity(user, null, persona, email));
  assert.doesNotThrow(() => assertTestIdentity(undefined, undefined, persona, email));
});

test("provisionnement staging : refuse un compte local, réel, non confirmé ou d'un autre environnement", () => {
  for (const invalid of [
    { ...user, app_metadata: {} },
    { ...user, app_metadata: { planetls_local_dev: true } },
    { ...user, app_metadata: { planetls_staging_test: true, environment: "production" } },
    { ...user, email_confirmed_at: null },
  ]) assert.throws(() => assertTestIdentity(invalid, profile, persona, email));
});

test("provisionnement staging : refuse les incohérences sans écraser le profil existant", () => {
  for (const invalid of [
    { ...profile, id: "another-id" }, { ...profile, email: "another@example.test" },
    { ...profile, role: "admin" }, { ...profile, category: "admin" },
    { ...profile, status: "suspended" }, { ...profile, onboarding_complete: false },
  ]) {
    const before = structuredClone(invalid);
    assert.throws(() => assertTestIdentity(user, invalid, persona, email));
    assert.deepEqual(invalid, before);
  }
  assert.throws(() => assertTestIdentity(undefined, profile, persona, email));
});
