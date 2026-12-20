// Per-person storage: each person's profile, memory and history stay separate.
const test = require("node:test");
const assert = require("node:assert");

function freshAP(initial) {
  const store = JSON.parse(JSON.stringify(initial));
  globalThis.chrome = { storage: { local: {
    get: async (k) => { const o = {}; [].concat(k).forEach((x) => { if (store[x] !== undefined) o[x] = JSON.parse(JSON.stringify(store[x])); }); return o; },
    set: async (o) => Object.assign(store, JSON.parse(JSON.stringify(o))),
    remove: async (k) => [].concat(k).forEach((x) => delete store[x]),
  } } };
  delete globalThis.AP;
  delete require.cache[require.resolve("../content/shared.js")];
  return { AP: require("../content/shared.js"), store };
}

test("data saved before people existed moves to the first person", async () => {
  const { AP, store } = freshAP({ profile: { firstName: "Asha", lastName: "Verma" }, memory: [{ q: "q", a: "a" }], settings: { apiKey: "k" } });
  const { people, active } = await AP.people();
  assert.equal(people.length, 1);
  assert.equal(active.name, "Asha Verma");
  assert.equal(active.setupDone, true);
  assert.equal((await AP.get("profile")).profile.firstName, "Asha");
  assert.equal(store.profile, undefined, "old copy removed");
  assert.equal((await AP.get("settings")).settings.apiKey, "k", "settings stay shared");
});

test("each person has their own profile, memory and history", async () => {
  const { AP } = freshAP({});
  await AP.people();
  await AP.set({ profile: { firstName: "Asha" }, memory: [{ q: "How did you hear?", a: "LinkedIn" }] });
  const ravi = await AP.addPerson("Ravi");
  assert.deepEqual(await AP.get(["profile", "memory"]), {}, "new person starts empty");
  await AP.set({ profile: { firstName: "Ravi" } });
  assert.equal((await AP.people()).active.id, ravi);
  await AP.switchPerson("p1");
  const asha = await AP.get(["profile", "memory"]);
  assert.equal(asha.profile.firstName, "Asha");
  assert.equal(asha.memory[0].a, "LinkedIn");
  await AP.removePerson(ravi);
  const left = await AP.people();
  assert.equal(left.people.length, 1);
  assert.equal(left.active.id, "p1");
});
