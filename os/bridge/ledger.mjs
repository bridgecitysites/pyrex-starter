// Books: each business's own CRM and money ledger, kept in Pyrex's vault (vault/books/<business>.json)
// because Pyrex never writes into a business repo. The owner adds, moves and removes items with HUD buttons;
// every number on the Money tab comes from what he recorded. Privacy (CLAUDE.md): business and company names
// only, never a person's email or phone, so any text that looks like one is refused.
import fs from "node:fs";
import path from "node:path";
import { VAULT, isStarter, REPOS, OWNER_KEYS } from "./config.mjs";

const OWNER_BIZ = ["websites", "marketing", "e-commerce", "clipping", "r-d", "3d-model-house-tour", "pyrex"];
// the starter edition keeps books for each project its person links
const BIZ = { includes: (k) => /^[a-z0-9-]{1,40}$/.test(k) && (isStarter() ? REPOS.includes(k) : OWNER_BIZ.includes(k) || (REPOS.includes(k) && !OWNER_KEYS.includes(k))) };   // the owner's new ventures keep books too
const file = (b) => path.join(VAULT, "books", b + ".json");
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i, PHONE = /(\+?\d[\s().-]?){9,}/;

export function books(biz) {
  if (!BIZ.includes(biz)) return { error: "No such business." };
  try { const d = JSON.parse(fs.readFileSync(file(biz), "utf8")); return { crm: d.crm || [], money: d.money || [] }; } catch { return { crm: [], money: [] }; }
}

function clean(obj, max = 14) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {}).slice(0, max)) {
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,23}$/.test(k)) continue;
    if (typeof v === "number") { if (Number.isFinite(v)) out[k] = Math.round(v * 100) / 100; continue; }
    if (typeof v === "boolean") { out[k] = v; continue; }
    const s = String(v ?? "").trim().slice(0, 240);
    if (EMAIL.test(s) || PHONE.test(s.replace(/\d{4}-\d{2}-\d{2}/g, ""))) return { error: "Pyrex keeps business names only: no emails or phone numbers. Keep contact details in the business's own CRM." };
    out[k] = s;
  }
  return { out };
}

export function booksAction(biz, b) {
  if (!BIZ.includes(biz)) return { ok: false, error: "No such business." };
  const kind = b.kind === "money" ? "money" : b.kind === "crm" ? "crm" : null; if (!kind) return { ok: false, error: "Unknown list." };
  const d = books(biz), list = d[kind];
  if (b.action === "add" || b.action === "update") {
    const c = clean(b.item); if (c.error) return { ok: false, error: c.error };
    const it = c.out;
    if (kind === "crm" && !it.name) return { ok: false, error: "Give it a name." };
    if (kind === "money" && !(it.amount > 0)) return { ok: false, error: "Enter an amount above zero." };
    if (kind === "money" && !/^\d{4}-\d{2}-\d{2}$/.test(it.date || "")) it.date = new Date().toISOString().slice(0, 10);
    if (b.action === "add") list.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: new Date().toISOString(), ...it });
    else { const i = list.findIndex(x => x.id === b.id); if (i < 0) return { ok: false, error: "Not found." }; list[i] = { ...list[i], ...it, id: list[i].id, updated: new Date().toISOString() }; }
  } else if (b.action === "remove") { const i = list.findIndex(x => x.id === b.id); if (i < 0) return { ok: false, error: "Not found." }; list.splice(i, 1); }
  else return { ok: false, error: "Unknown action." };
  fs.mkdirSync(path.dirname(file(biz)), { recursive: true });
  fs.writeFileSync(file(biz), JSON.stringify({ crm: d.crm.slice(0, 2000), money: d.money.slice(0, 10000) }, null, 2));
  return { ok: true, ...d };
}
