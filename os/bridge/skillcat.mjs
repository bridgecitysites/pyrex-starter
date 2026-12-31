// Sorting skills by what they are for (owner, Dec 9): General, Security, or one of the businesses. Any skill that shows
// up (the library, Add skill, a search in the Lantern, a brother's own additions) gets a home the same way, by its words,
// so nothing sits in one long list. No model: keyword rules only, so text inside a description can't steer where it goes.
//   1. the person's own answer (vault/skill-categories.json, set by the Move control) wins;
//   2. then the owner's known list (skillcat-map.json, shipped with Pyrex);
//   3. then the rules below. A skill can also "help" other businesses (more than they need), as the owner described.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VAULT } from "./config.mjs";
import { PROFILE } from "./skillprofile.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const MINE = () => path.join(VAULT, "skill-categories.json");
export const CATS = [["general", "General"], ["security", "Security"], ["websites", "Website creation"], ["e-commerce", "E-commerce"], ["marketing", "Marketing agency"], ["clipping", "Clipping"], ["r-d", "R&D"]];
export const catLabel = (k) => (CATS.find(c => c[0] === k) || [k, k])[1];

const SECURITY = /\b(security|secure|vulnerab|malware|malicious|scan(ner|ning)?\b|inspect(or)?\b|safety verdict|owasp|pentest|secrets?\b|permissions?\b|sandbox|injection|threat|audit (of )?(skills?|plugins?|code))/i;
const GENERAL = /\b(claude code|answer style|writing style|sounds? like|humaniz|prompt|memory|context|documentation|productivity|git(hub)?\b|setup|settings|workflow|interview(s)? you|coding (habits|rules)|smallest change|library of skills|skills? library|agents? (team|for every)|every business|any (code )?library)/i;
const KNOWN = () => readJSON(path.join(HERE, "skillcat-map.json"), { sets: {} }).sets || {};
const MINEMAP = () => readJSON(MINE(), {});

// where a skill goes: { home, also: [business keys], by: "you" | "list" | "words" }
export function categorize(name, description = "") {
  name = String(name || "").toLowerCase();
  const mine = MINEMAP()[name]; if (mine && mine.home) return { home: mine.home, also: mine.also || [], by: "you" };
  const known = KNOWN()[name]; if (known) return { home: known.home, also: known.also || [], by: "list" };
  const text = (name.replace(/-/g, " ") + " " + String(description)).toLowerCase();
  if (SECURITY.test(text)) return { home: "security", also: [], by: "words" };
  const scores = Object.entries(PROFILE).filter(([k]) => k !== "pyrex" && k !== "hq").map(([k, terms]) => {
    let s = 0; for (const t of terms) { const hit = t.length <= 3 ? text.includes(" " + t + " ") : text.includes(t); if (hit) s += name.replace(/-/g, " ").includes(t) ? 2 : 1; } return [k, s]; }).sort((a, b) => b[1] - a[1]);
  const [top, topScore] = scores[0] || [null, 0];
  if (!topScore || topScore < 3) return { home: GENERAL.test(text) || !topScore ? "general" : "general", also: [], by: "words" };
  if (GENERAL.test(text) && topScore < 5) return { home: "general", also: [], by: "words" };
  return { home: top, also: scores.slice(1).filter(([, s]) => s >= Math.max(3, topScore - 2)).map(([k]) => k), by: "words" };
}

// the owner's or brother's own answer for one skill (the Move control)
export function moveSkill(name, home) {
  name = String(name || "").toLowerCase(); if (!/^[a-z0-9][a-z0-9-]{0,48}$/.test(name)) return { ok: false, error: "That isn't a skill name." };
  if (!CATS.some(c => c[0] === home) && home !== "") return { ok: false, error: "Pick a category from the list." };
  const m = MINEMAP(); if (home === "") delete m[name]; else m[name] = { home, also: (m[name] || {}).also || [] };
  fs.mkdirSync(path.dirname(MINE()), { recursive: true }); fs.writeFileSync(MINE(), JSON.stringify(m, null, 2) + "\n");
  return { ok: true, home: home || categorize(name).home };
}
