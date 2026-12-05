import assert from "node:assert/strict";
import test from "node:test";
import { A, B, detail, mountWorkspace, settle } from "./helpers/admin-people-workspace.mts";

test("Une réponse A tardive ne remplace jamais la fiche B sélectionnée", async t => {
  const f = await mountWorkspace(); t.after(() => f.unmount());
  f.open(B); f.render();
  await settle();
  f.resolveRead(B, 0); await settle(); f.render();
  assert.equal(f.detailName(), "Compte B");
  f.resolveRead(A, 0); await settle(); f.render();
  assert.equal(f.detailName(), "Compte B");
});

test("Le retour A → B → A ignore l’ancienne lecture A et tout ancien gestionnaire d’action", async t => {
  const f = await mountWorkspace(); t.after(() => f.unmount());
  f.resolveRead(A, 0); await settle(); f.render();
  const oldAction = f.button(/Suspendre le compte/)!.props!.onClick;
  f.open(B); f.render(); await settle();
  f.open(A); f.render(); await settle();
  assert.equal(f.reads.filter(read => read.id === B)[0].signal?.aborted, true);
  void oldAction(); await settle();
  assert.deepEqual(f.patches, []);
  assert.equal(f.detailName(), "");
  f.resolveRead(A, 1); await settle(); f.render();
  assert.equal(f.detailName(), "Compte A");
  void oldAction(); await settle();
  assert.deepEqual(f.patches, []);
});

test("Une erreur tardive A n’efface ni la lecture B en cours ni son résultat", async t => {
  const f = await mountWorkspace(); t.after(() => f.unmount());
  f.open(B); f.render(); await settle();
  f.reads.find(read => read.id === A)!.reject(new Error("Erreur ancienne A"));
  await settle(); f.render();
  assert.equal(f.detailLoading(), true);
  assert.equal(f.alertText(), "");
  f.resolveRead(B, 0); await settle(); f.render();
  assert.equal(f.detailName(), "Compte B");
});

test("Une fiche dont l’identité ne correspond pas est refusée ; le même compte peut être relu", async t => {
  const f = await mountWorkspace(); t.after(() => f.unmount());
  f.resolveRead(A, 0, detail(B)); await settle(); f.render();
  assert.equal(f.detailName(), "");
  assert.match(f.alertText(), /ne correspond pas/);
  assert.equal(f.button(/Suspendre le compte/), undefined);
  f.open(A); await settle(); f.render();
  f.resolveRead(A, 1); await settle(); f.render();
  assert.equal(f.detailName(), "Compte A");
});

test("Les quatre actions sensibles utilisent l’identité et les données de la fiche réellement validée", async t => {
  const cases = [
    { label: /Suspendre le compte/, expected: { status: "suspended" } },
    { label: /Réactiver le compte/, expected: { status: "active" } },
    { label: /Marquer le parcours terminé|Réouvrir le parcours/, expected: null },
    { label: null, expected: { role: "owner_pro" } },
  ];
  for (const id of [A, B]) for (const action of cases) {
    const f = await mountWorkspace(); t.after(() => f.unmount());
    if (id === B) { f.open(B); f.render(); await settle(); }
    const record = detail(id);
    if (action.expected && "status" in action.expected && action.expected.status === "active") record.user.status = "suspended";
    f.resolveRead(id, 0, record); await settle(); f.render();
    f.state.holdPatches = true;
    if (action.label) {
      const button = f.button(action.label)!;
      assert.equal(button.props!.disabled, false);
      void button.props!.onClick();
    } else {
      const select = f.roleSelect()!;
      assert.equal(select.props!.value, "owner");
      void select.props!.onChange({ target: { value: "owner_pro" } });
    }
    await settle();
    assert.equal(f.patches.length, 1);
    assert.equal(f.patches[0].id, id);
    assert.deepEqual(f.patches[0].body, action.expected ?? { onboardingComplete: !record.user.onboardingComplete });
  }
});

test("Un PATCH en vol reste lié à A, empêche les doubles actions et ne recharge pas A au-dessus de B", async t => {
  const f = await mountWorkspace(); t.after(() => f.unmount());
  f.resolveRead(A, 0); await settle(); f.render();
  f.state.holdPatches = true;
  const action = f.button(/Suspendre le compte/)!.props!.onClick;
  void action(); void action();
  assert.equal(f.patches.length, 1);
  assert.equal(f.patches[0].id, A);
  f.open(B); f.render(); await settle();
  f.resolveRead(B, 0); await settle(); f.render();
  const buttonB = f.button(/Suspendre le compte/)!;
  assert.equal(buttonB.props!.disabled, true);
  void buttonB.props!.onClick();
  assert.equal(f.patches.length, 1);
  f.patches[0].resolve(f.response({ ok: true })); await settle(); f.render();
  assert.equal(f.detailName(), "Compte B");
  assert.equal(f.reads.filter(read => read.id === A).length, 1);
  void f.button(/Réouvrir le parcours/)!.props!.onClick(); await settle();
  assert.equal(f.patches[1].id, B);
  assert.deepEqual(f.patches[1].body, { onboardingComplete: false });
});

test("Un refus tardif du PATCH A n’est pas affiché comme une erreur du compte B", async t => {
  const f = await mountWorkspace(); t.after(() => f.unmount());
  f.resolveRead(A, 0); await settle(); f.render();
  f.state.holdPatches = true;
  void f.button(/Suspendre le compte/)!.props!.onClick();
  f.open(B); f.render(); await settle();
  f.resolveRead(B, 0); await settle(); f.render();
  f.patches[0].resolve(f.response({ error: "Refus pour A" }, 403)); await settle(); f.render();
  assert.equal(f.detailName(), "Compte B");
  assert.equal(f.alertText(), "");
});

test("Une relecture du même compte invalide les anciennes actions fondées sur son ancien état", async t => {
  const f = await mountWorkspace(); t.after(() => f.unmount());
  f.resolveRead(A, 0); await settle(); f.render();
  const oldAction = f.button(/Marquer le parcours terminé/)!.props!.onClick;
  f.open(A); await settle(); f.render();
  const current = detail(A); current.user.onboardingComplete = true;
  f.resolveRead(A, 1, current); await settle(); f.render();
  void oldAction(); await settle();
  assert.equal(f.patches.length, 0);
  f.state.holdPatches = true;
  void f.button(/Réouvrir le parcours/)!.props!.onClick(); await settle();
  assert.deepEqual(f.patches[0].body, { onboardingComplete: false });
});

test("Le démontage annule la lecture et ignore ses réponses tardives", async () => {
  const f = await mountWorkspace();
  f.unmount();
  assert.equal(f.reads[0].signal?.aborted, true);
  f.resolveRead(A, 0); await settle(); f.render();
  assert.equal(f.detailName(), "");
  assert.deepEqual(f.patches, []);
});

test("Un changement de sélection bloque les actions anciennes et celles issues d’une fiche non chargée", async t => {
  const f = await mountWorkspace(); t.after(() => f.unmount());
  f.resolveRead(A, 0); await settle(); f.render();
  const oldAction = f.button(/Marquer le parcours terminé/)!.props!.onClick;
  f.open(B); f.render();
  const mismatchedAction = f.button(/Marquer le parcours terminé/);
  if (mismatchedAction) void mismatchedAction.props!.onClick();
  void oldAction(); await settle();
  assert.deepEqual(f.patches, []);
  assert.equal(f.detailName(), "");
});
