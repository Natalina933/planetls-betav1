import assert from "node:assert/strict";
import test from "node:test";
import { assertTestIdentity, provisionIndividualAccount } from "../../scripts/setup-staging-test-accounts.mjs";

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

function individualFixture() {
  const calls = [];
  let user;
  let profile;
  let password;
  let refuseProfile = false;
  const client = {
    from(table) {
      return {
        select() {
          return {
            eq() { return this; },
            async maybeSingle() { return { data: table === "categories" ? { key: "proprietaire" } : profile }; },
          };
        },
        async insert(value) {
          calls.push("profil");
          if (refuseProfile) return { error: true };
          profile = value;
          return {};
        },
      };
    },
    auth: { admin: {
      async createUser(value) {
        calls.push("auth");
        assert.ok(value.ban_duration);
        user = { id: "fixture-b", email: value.email, role: "authenticated", email_confirmed_at: "2026-12-08",
          banned_until: "2099-01-01", app_metadata: value.app_metadata, user_metadata: value.user_metadata };
        return { data: { user } };
      },
      async getUserById() { return { data: { user } }; },
      async updateUserById(id, value) {
        calls.push("activation");
        assert.equal(id, "fixture-b");
        assert.equal("password" in value, false);
        assert.equal(profile.role, "owner");
        user = { ...user, banned_until: null, app_metadata: { ...user.app_metadata, ...value.app_metadata } };
        return { data: { user } };
      },
    } },
  };
  const run = (apply, account = "owner-b") => provisionIndividualAccount({
    account, apply, client, findAuth: async () => user,
    credentials: {
      read: () => password,
      save: () => { calls.push("secret privé"); return password = "fixture-only"; },
    },
  });
  return { calls, run, refuseProfile: (value) => { refuseProfile = value; }, invalidate: () => { user.app_metadata.planetls_fixture_account = "other"; } };
}

test("mode individuel : simulation sans écriture, création et rejeu idempotent", async () => {
  const f = individualFixture();
  assert.deepEqual(await f.run(false), { state: "absent", changed: false });
  assert.deepEqual(f.calls, []);
  await assert.rejects(f.run(true, "admin"), /inconnu/);
  assert.deepEqual(await f.run(true), { state: "ready", changed: true });
  assert.deepEqual(await f.run(true), { state: "ready", changed: false });
  assert.deepEqual(f.calls, ["secret privé", "auth", "profil", "activation"]);
});

test("mode individuel : garde Auth suspendu après un échec du profil et reprend sans doublon", async () => {
  const f = individualFixture();
  f.refuseProfile(true);
  await assert.rejects(f.run(true), /Auth créé et suspendu/);
  assert.deepEqual(await f.run(false), { state: "auth_ready", changed: false });
  f.refuseProfile(false);
  assert.deepEqual(await f.run(true), { state: "ready", changed: true });
  assert.deepEqual(f.calls, ["secret privé", "auth", "profil", "profil", "activation"]);
});

test("mode individuel : refuse la reprise d’une identité différente", async () => {
  const f = individualFixture();
  await f.run(true);
  f.invalidate();
  await assert.rejects(f.run(true), /identité Auth/i);
  assert.deepEqual(f.calls, ["secret privé", "auth", "profil", "activation"]);
});
