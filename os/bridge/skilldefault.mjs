// "Set up <business>" for every business (owner, Dec 9). data/skill-profiles.json has hand-written lists for the businesses
// that need their own sets (Web Forge, Clipping, R&D). Every other business gets the library's standing rules instead, so
// the button is never missing: the same rules the library's CLAUDE.md records as approved by the owner.
//   - Security and general sets, every business (owner rule, Nov 16): claude-security, skillspector, claude-md-management, claude-code-setup.
//   - Base sets, every business (library plan, Nov 5): caveman and i-have-adhd (how Claude answers the owner), humanizer (words customers read).
//   - Agents, every business: exec-team (recommends and drafts; the owner approves).
// A business the owner calls "kept small" (Main, HQ, Job finder, the library repo itself) gets the security set and the two
// answer-shaping sets, plus humanizer where it writes to people. Names the library doesn't hold are skipped, never invented,
// and nothing here is paid: a paid set is never turned on by a rule.
const GENERAL = [
  ["claude-security", "Scans our own code for security problems and drafts fixes; never applies them"],
  ["skillspector", "Scans any outside skill before it is added"],
  ["claude-md-management", "Keeps this business's CLAUDE.md short and current"],
  ["claude-code-setup", "Keeps the Claude Code setup lean"],
];
// Security sets waiting for the library's scan (owner, Dec 9: "if they are accredited, add them right away"). A name the library doesn't hold
// is skipped, so none of these appears until its scan passes and it is approved into the library; then Set up offers it in every business.
// gitleaks is not a skill (a pre-commit tool), so it is not here. agent-scan needs a Snyk account and stays out.
const SECURITY = [
  ["security-baseline", "Security floor for a website before launch and each quarter: HTTPS, headers, cookies, secrets"],
  ["supply-chain-risk-auditor", "Checks a project's dependencies for known risks, abandoned packages and install scripts"],
  ["differential-review", "Security review of a code change, with a report"],
  ["static-analysis", "Semgrep and CodeQL scans of our own code. Confirm CodeQL's licence before using it on private client code"],
  ["skill-scanner", "A second scanner for agent skills, beside skillspector"],
];
const ANSWERS = [
  ["caveman", "Shorter answers to you, answer first"],
  ["i-have-adhd", "Next step first, steps numbered"],
];
const WORDS = [["humanizer", "Words a customer reads sound like a person"]];
const AGENTS = [["exec-team", "CEO, CFO, CMO, sales lead and compliance reviewer: they recommend and draft, you approve"]];

const RULES = {
  pyrex: [...GENERAL, ...SECURITY, ...ANSWERS],
  hq: [...GENERAL, ...SECURITY, ...ANSWERS],
  "skills-library": [...GENERAL, ...SECURITY, ...ANSWERS],
  "job-finder": [...GENERAL, ...SECURITY, ...ANSWERS, ...WORDS],
};
const FULL = [...GENERAL, ...SECURITY, ...ANSWERS, ...WORDS, ...AGENTS];

// the profile for one business: its own list first, then the standing rules for whatever it doesn't list yet.
export function profileWithDefaults(scope, own, libraryNames) {
  const P = own || {}, have = new Set((P.add || []).map(a => a.set)), add = (P.add || []).map(a => ({ ...a }));
  for (const [set, why] of RULES[scope] || FULL) {
    if (have.has(set) || !libraryNames.has(set)) continue;
    add.push({ set, why, auto: true }); have.add(set);
  }
  return { note: P.note || "", add, off: P.off || [], about_off: P.about_off || "" };
}
