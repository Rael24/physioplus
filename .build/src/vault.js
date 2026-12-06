/* Physio+ : verrouillage par code et coffre chiffré (AES-GCM 256, clé PBKDF2-SHA-256 dérivée du code) */
(() => {
  const DBN = "physioplus", ST = "kv", VK = "vault", ITER = 310000, LOCK_MS = 5 * 60 * 1000;
  const te = new TextEncoder(), td = new TextDecoder();
  const $ = id => document.getElementById(id);
  const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open(DBN, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const idbGet = async k => { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction(ST).objectStore(ST).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };
  const idbSet = async (k, v) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction(ST, "readwrite"); t.objectStore(ST).put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); };
  const derive = async (code, salt) => crypto.subtle.deriveKey({name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256"}, await crypto.subtle.importKey("raw", te.encode(code), "PBKDF2", false, ["deriveKey"]), {name: "AES-GCM", length: 256}, false, ["encrypt", "decrypt"]);
  const seal = async (key, salt, obj) => { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv}, key, te.encode(JSON.stringify(obj)))); return {app: "physioplus", v: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct), at: new Date().toISOString()}; };
  const open = async (key, blob) => JSON.parse(td.decode(await crypto.subtle.decrypt({name: "AES-GCM", iv: unb64(blob.iv)}, key, unb64(blob.ct))));

  let KEY = null, SALT = null, MAP = null, timer = null, dirty = false;
  const flush = async () => { clearTimeout(timer); if (!dirty || !KEY) return; dirty = false; await idbSet(VK, await seal(KEY, SALT, Object.fromEntries(MAP))); };
  const schedule = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 300); };
  const makeLS = () => ({
    getItem: k => MAP.has(k) ? MAP.get(k) : null,
    setItem: (k, v) => { MAP.set(String(k), String(v)); schedule(); },
    removeItem: k => { MAP.delete(k); schedule(); },
    key: i => [...MAP.keys()][i] ?? null,
    get length() { return MAP.size; },
    keys: () => [...MAP.keys()],
    clear: () => { MAP.clear(); schedule(); }
  });

  let fails = 0, waitUntil = 0;
  function msg(t, err) { const m = $("lkMsg"); m.textContent = t || ""; m.classList.toggle("err", !!err); }
  function mode(m) { document.querySelectorAll("#lock [data-m]").forEach(x => x.hidden = x.dataset.m !== m); msg(""); setTimeout(() => document.querySelector(`#lock [data-m="${m}"] input`)?.focus(), 30); }
  function start(data) {
    MAP = new Map(Object.entries(data || {})); window.LS = makeLS();
    document.body.classList.remove("locked"); $("lock").hidden = true;
    try { navigator.storage?.persist?.(); } catch (e) {}
    window.__startApp();
  }
  async function unlock() {
    if (Date.now() < waitUntil) { msg(`Trop d’essais : patiente ${Math.ceil((waitUntil - Date.now()) / 1000)} s.`, true); return; }
    const code = $("lkCode").value; if (!code) return; msg("Déverrouillage…");
    const blob = await idbGet(VK);
    try { SALT = unb64(blob.salt); KEY = await derive(code, SALT); const data = await open(KEY, blob); fails = 0; start(data); }
    catch (e) { KEY = null; fails++; if (fails >= 5) { waitUntil = Date.now() + 30000; fails = 0; } msg("Code incorrect.", true); $("lkCode").select(); }
  }
  async function create() {
    const a = $("lkNew").value, b = $("lkNew2").value;
    if (a.length < 6) { msg("Au moins 6 caractères.", true); return; }
    if (a !== b) { msg("Les deux codes ne correspondent pas.", true); return; }
    msg("Création du coffre…"); SALT = crypto.getRandomValues(new Uint8Array(16)); KEY = await derive(a, SALT);
    await idbSet(VK, await seal(KEY, SALT, {})); start({});
  }
  let pendingImport = null;
  async function importPick(file) {
    try { const blob = JSON.parse(await file.text()); if (blob.app !== "physioplus" || !blob.ct) throw 0; pendingImport = blob; mode("imp"); }
    catch (e) { msg("Ce fichier n’est pas une sauvegarde Physio+.", true); }
  }
  async function importOpen() {
    const code = $("lkImpCode").value; msg("Ouverture de la sauvegarde…");
    try { const salt = unb64(pendingImport.salt), key = await derive(code, salt); const data = await open(key, pendingImport); SALT = salt; KEY = key; await idbSet(VK, pendingImport); pendingImport = null; start(data); }
    catch (e) { msg("Code incorrect pour cette sauvegarde.", true); }
  }

  window.__vault = {
    flush,
    lock: async () => { await flush(); location.reload(); },
    exportBackup: async () => { await flush(); return idbGet(VK); },
    changeCode: async (oldCode, newCode) => {
      if (newCode.length < 6) throw new Error("Au moins 6 caractères.");
      const blob = await idbGet(VK); await open(await derive(oldCode, unb64(blob.salt)), blob);
      SALT = crypto.getRandomValues(new Uint8Array(16)); KEY = await derive(newCode, SALT); dirty = true; await flush();
    },
    importBackup: async (file, code) => {
      const blob = JSON.parse(await file.text()); if (blob.app !== "physioplus") throw new Error("Fichier non reconnu.");
      const salt = unb64(blob.salt), key = await derive(code, salt); const data = await open(key, blob);
      SALT = salt; KEY = key; await idbSet(VK, blob); MAP = new Map(Object.entries(data)); location.reload();
    }
  };

  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); flush(); }
    else if (KEY && hiddenAt && Date.now() - hiddenAt > LOCK_MS) location.reload();
  });
  addEventListener("pagehide", () => { flush(); });

  document.addEventListener("DOMContentLoaded", async () => {
    $("lkGo").addEventListener("click", unlock); $("lkCode").addEventListener("keydown", e => { if (e.key === "Enter") unlock(); });
    $("lkCreate").addEventListener("click", create); $("lkNew2").addEventListener("keydown", e => { if (e.key === "Enter") create(); });
    document.querySelectorAll("#lock [data-imp]").forEach(b => b.addEventListener("click", () => $("lkFile").click()));
    $("lkFile").addEventListener("change", () => { const f = $("lkFile").files?.[0]; if (f) importPick(f); $("lkFile").value = ""; });
    $("lkImpGo").addEventListener("click", importOpen); $("lkImpCode").addEventListener("keydown", e => { if (e.key === "Enter") importOpen(); });
    $("lkBack").addEventListener("click", async () => mode((await idbGet(VK)) ? "unlock" : "new"));
    try { mode((await idbGet(VK)) ? "unlock" : "new"); } catch (e) { msg("Stockage indisponible sur ce navigateur.", true); }
  });
  if ("serviceWorker" in navigator && location.protocol !== "file:") addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
})();
