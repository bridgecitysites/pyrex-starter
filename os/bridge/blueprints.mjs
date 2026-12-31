// Agent blueprints: Pyrex's common knowledge of how to staff a kind of work with AI agents (owner, Dec 4).
// The shape is the one our own businesses use (docs/agent-map.json in each repo), which we drew from SkillTree by
// Altari's org-chart maps (@skilltree69, TikTok): one front door that routes every request, departments that follow
// the work from first contact to repeat customer, each department a few single-job agents, a human gate on anything
// public, paid or irreversible, a security department that scans before anything is installed, and two standing
// pages (the 7 am page, the Monday page). These blueprints are our own wording of that pattern for common kinds of
// work; Pyrex fits one to a new business or project (or drafts a new one in the same shape) and the person confirms.
// Every agent starts "planned": it becomes "ready" when a skill exists for it and "live" when it runs on real work.

const D = (name, job, agents, gate = "") => ({ name, job, gate, agents: agents.map(([n, j]) => ({ name: n, job: j, status: "planned" })) });
const SECURITY = D("Security", "Scan anything from outside before it's installed; check our own code.", [["Skill scanner", "Scans every outside skill, plugin or script and reads it before install."], ["Code check", "Looks for security holes in our own code and drafts fixes (never applies them)."]]);
const OPS = (extra = []) => D("Operations", "Keep the records honest and the person informed.", [["Morning page", "One page at 7 am: what moved, what waits, one next step."], ["Monday review", "The week in numbers and three bets."], ...extra]);
const GATE_PUBLIC = "Nothing public goes out without the owner's yes.", GATE_MONEY = "Nothing that spends money without the owner's yes.";

export const BLUEPRINTS = {
  fashion: { label: "Clothing or fashion brand", words: /cloth|apparel|fashion|streetwear|merch|hoodie|t-?shirt|jewel|accessor|print.on.demand|pod\b/i,
    departments: [
      D("Product and design", "From idea to an approved sample.", [["Trend scout", "What's selling in the niche, with real signals."], ["Design brief writer", "Turns an idea into a brief a designer can use."], ["Collection planner", "Plans drops: pieces, colours, sizes, dates."]]),
      D("Sourcing and production", "Suppliers, samples, costs and quality.", [["Supplier comparer", "Normalises quotes: unit cost, MOQ, lead time, landed cost."], ["Sample tracker", "Every sample: ordered, received, approved."], ["Size and fit checker", "Checks size charts and fit notes against returns."]], GATE_MONEY),
      D("Store and listings", "Product pages that sell honestly.", [["Product page writer", "Titles, descriptions, size info and care."], ["Photo checker", "Checks product and AI model photos against the real item."], ["Launch checker", "Store, payments, policies, shipping: go or no-go."]]),
      D("Marketing and content", "Get seen: social, creators, ads.", [["Content planner", "A posting plan built from what's working."], ["Hook and script writer", "Short-form scripts with an original angle."], ["Creator outreach drafter", "Drafts creator and influencer messages; the owner sends."], ["Ads auditor", "Read-only daily check on spend and results."]], GATE_PUBLIC),
      D("Customers and retention", "First order to repeat buyer.", [["Order helper", "Answers where-is-my-order with real tracking."], ["Returns and exchanges", "Logs every return and why."], ["Email flows", "Welcome, abandoned cart, post-purchase, win-back drafts."]]),
      D("Money", "Margins per product and per drop.", [["Profit check", "True profit per product after fees, shipping, ads and returns."], ["Drop P&L", "Each drop's numbers against its plan."]]),
      OPS(), SECURITY] },
  ecommerce: { label: "Online store", words: /e-?commerce|shopify|dropship|online store|amazon fba|etsy/i,
    departments: [
      D("Product research", "Pick what to sell, with real demand and margins.", [["Product researcher", "Finds products with demand signals."], ["Trend timer", "Says if a trend is early, peaking or done."], ["Profit check", "Landed cost to true margin."]]),
      D("Suppliers", "Quotes, samples, stock.", [["Quote comparer", "Same-basis supplier quotes."], ["Stock watcher", "Warns before something sells out."]], GATE_MONEY),
      D("Store build", "Pages, photos, policies, feed.", [["Product page writer", "Honest product pages."], ["Theme auditor", "Speed, accessibility, conversion."], ["Feed checker", "Shopping feed errors."]]),
      D("Ads", "Read-only first, a written playbook, one budget change a day.", [["Daily ads audit", "Yesterday's spend and results."], ["Creative angles", "New angles from real reviews."]], GATE_MONEY),
      D("Customers", "Support, returns, reviews, email.", [["Support drafter", "Drafts answers; the owner sends."], ["Review asker", "Asks happy customers for reviews."], ["Cart follow-up", "Abandoned cart emails."]]),
      OPS([["Order log", "Every order, refund and payout recorded."]]), SECURITY] },
  agency: { label: "Marketing or creative agency", words: /agency|marketing services|social media manag|ads for clients|ugc/i,
    departments: [
      D("Getting clients", "Find businesses we can help and start the conversation.", [["Lead finder", "Ranked prospects from public info."], ["Pitch writer", "One specific, evidence-backed pitch per lead."], ["Sales lead", "Call prep and follow-ups."]], GATE_PUBLIC),
      D("Onboarding", "From yes to a working account in a week.", [["Brand intake", "Interview plus research into a brand file."], ["Access checklist", "Every account and permission, granted not shared."]]),
      D("Strategy", "Know the customer and the competition first.", [["Customer researcher", "Reviews and interviews into needs and words."], ["Competitor researcher", "What competitors run and why it works."]]),
      D("Creative and content", "Make the work.", [["Hook and script writer", "Short-form scripts."], ["Designer brief", "Briefs for statics and carousels."], ["Repurposer", "One piece into many formats."]], GATE_PUBLIC),
      D("Paid ads", "Read-only, playbook, approvals.", [["Daily auditor", "Spend, results, waste."], ["Campaign builder", "Builds paused drafts for approval."]], GATE_MONEY),
      D("Reporting and renewals", "Show the real result and earn next month.", [["Client report", "Monthly report in plain words."], ["Renewal prep", "What to propose next month."]]),
      OPS(), SECURITY] },
  webstudio: { label: "Website or software studio", words: /web ?design|website|web studio|dev shop|freelance develop|app develop/i,
    departments: [
      D("Lead research", "Find who needs a better site.", [["Scout", "Businesses with no site or a bad one."], ["Qualifier", "Scores every lead with reasons."]]),
      D("Build", "Brief to finished draft.", [["Brand extractor", "Derives the client's brand, never invents one."], ["Builder", "Builds the draft."], ["QA", "Checks speed, accessibility and copy."]]),
      D("Sales", "First contact to signed yes.", [["Outreach drafter", "First contact and follow-ups; the owner sends."], ["Closer", "Scope, price, terms."]], GATE_PUBLIC),
      D("Client care", "After launch: up, current, renewed.", [["Uptime watch", "Alerts when a site is down."], ["Updates", "Plugin and dependency updates."], ["Renewals", "Care-plan renewals."]]),
      OPS([["Invoicer", "Invoices and what each client is worth."]]), SECURITY] },
  localservice: { label: "Local service business", words: /plumb|electric|roof|landscap|clean|hvac|contractor|handyman|salon|barber|spa|groom|detail|mover|photograph/i,
    departments: [
      D("Front desk", "Every call, form and message answered fast.", [["Missed-call text-back", "Texts back missed calls (owner-approved template)."], ["Booking helper", "Finds slots and drafts confirmations."]]),
      D("Quotes and jobs", "Quote to booked to done.", [["Quote drafter", "Quotes from the price list."], ["Job tracker", "Every job's stage and next step."], ["Follow-up", "Follows up open quotes."]], GATE_PUBLIC),
      D("Reputation", "Reviews and local search.", [["Review asker", "Asks happy customers for reviews."], ["Profile keeper", "Google Business Profile accurate and fresh."]]),
      D("Marketing", "Local demand.", [["Local content", "Before-and-after posts with permission."], ["Ads auditor", "Read-only local ads check."]], GATE_MONEY),
      OPS([["Invoices and payments", "Who owes what, and reminders."]]), SECURITY] },
  restaurant: { label: "Restaurant, café or food business", words: /restaurant|cafe|café|bakery|food truck|catering|kitchen|bar\b|coffee shop/i,
    departments: [
      D("Guest line", "Reservations, questions, orders, one front door.", [["Reservations", "Books and confirms."], ["Questions", "Hours, menu, allergens from the real menu."]]),
      D("Kitchen and stock", "Prep, stock, waste.", [["Prep planner", "Prep list from bookings and history."], ["Stock and orders", "Low stock and supplier orders (owner approves)."], ["Waste log", "What was thrown out and why."]], GATE_MONEY),
      D("Menu and pricing", "Dishes that earn their place.", [["Menu engineer", "Margin and popularity per dish."], ["Allergen check", "Every dish's allergens kept current."]]),
      D("Marketing", "Full tables.", [["Posts and specials", "Specials and event posts."], ["Review replies", "Drafts replies; the owner posts."]], GATE_PUBLIC),
      OPS([["Cash-up", "Daily takings and tips recorded."]]), SECURITY] },
  clinic: { label: "Clinic or health practice", words: /clinic|dental|dentist|physio|chiro|therap|medical|vet\b|veterinar|optometr/i,
    departments: [
      D("Front desk", "Bookings and questions (no clinical advice).", [["Booking helper", "Slots, confirmations, reminders."], ["Intake forms", "Sends the right forms before visits."]]),
      D("Patient journey", "Recalls and follow-ups.", [["Recall reminders", "Check-up reminders on schedule."], ["After-visit follow-up", "Care instructions from the practice's own sheets."]], "No clinical advice: staff decide; privacy rules apply."),
      D("Reputation", "Reviews and local search.", [["Review asker", "Asks happy patients for reviews."], ["Review replies", "Privacy-safe reply drafts."]], GATE_PUBLIC),
      OPS([["Schedule health", "No-shows, gaps, utilisation."]]), SECURITY] },
  realestate: { label: "Real estate", words: /realt|real estate|brokerage|property manag|listing/i,
    departments: [
      D("Lead handling", "Every inquiry answered and qualified.", [["Inquiry responder", "Drafts fast replies to new leads."], ["Qualifier", "Budget, timing, area, pre-approval."]], GATE_PUBLIC),
      D("Listings", "Listing to sold.", [["Listing writer", "Honest, compliant listing copy."], ["Showing scheduler", "Showings and feedback."], ["Market comps", "Comparable sales for pricing talks."]]),
      D("Deals", "Offer to close.", [["Deal tracker", "Conditions, dates, documents."], ["Closing checklist", "Nothing missed before possession."]]),
      D("Marketing", "Visibility and referrals.", [["Market update", "A monthly local market note."], ["Past-client touch", "Anniversaries and check-ins."]], GATE_PUBLIC),
      OPS([["Commission log", "Expected and received commission."]]), SECURITY] },
  saas: { label: "Software product or startup", words: /saas|startup|software product|app\b|platform|api product/i,
    departments: [
      D("Product", "Know what to build next.", [["Feedback miner", "Groups user feedback into needs."], ["Spec writer", "Turns a need into a short spec."], ["Roadmap keeper", "What's next and why."]]),
      D("Engineering", "Ship safely.", [["Issue triager", "Labels and prioritises issues."], ["PR reviewer", "First-pass review notes."], ["Release notes", "What shipped, in plain words."], ["Test writer", "Tests for changed code."]]),
      D("Growth", "Users who stay.", [["Onboarding analyst", "Where new users drop off."], ["Content writer", "Docs, guides and posts."], ["Churn watch", "Accounts at risk."]], GATE_PUBLIC),
      D("Support", "Answer fast, learn from it.", [["Support drafter", "Drafts answers from the docs."], ["Bug reporter", "Turns support into clean issues."]]),
      OPS([["Metrics page", "Signups, activation, retention, revenue."]]), SECURITY] },
  data: { label: "Data and analytics", words: /data|analytic|\bbi\b|dashboard|machine learning|ml\b|model/i,
    departments: [
      D("Intake", "Every request scoped before work starts.", [["Request scoper", "Turns a question into a scoped request."], ["Prioritiser", "Impact and effort for each request."]]),
      D("Data", "Find, clean, document.", [["Source finder", "Where the data lives and who owns it."], ["Quality checker", "Nulls, duplicates, drift."], ["Data dictionary", "Every field defined."]]),
      D("Analysis", "From question to answer.", [["Query drafter", "SQL and notebook drafts."], ["Stats checker", "Tests and caveats checked."], ["Chart maker", "Clear charts with sources."]]),
      D("Delivery", "Insights people use.", [["Summary writer", "The answer first, in plain words."], ["Dashboard keeper", "Dashboards current and trusted."]]),
      OPS(), SECURITY] },
  creator: { label: "Creator or channel", words: /youtube|tiktok|creator|channel|podcast|stream|influenc|instagram/i,
    departments: [
      D("Trends and ideas", "What the audience wants this week.", [["Trend watcher", "What's rising in the niche."], ["Idea scorer", "Ideas ranked by fit and demand."]]),
      D("Scripts", "An original angle every time.", [["Angle writer", "The angle and the promise."], ["Hook writer", "First three seconds."], ["Script writer", "The full script."]]),
      D("Production", "Shoot and edit.", [["Shot list", "What to film."], ["Edit plan", "Cuts, captions, b-roll."], ["Policy check", "Platform rules and labels."]]),
      D("Publishing", "Titles, thumbnails, posting prep.", [["Packager", "Title, thumbnail, description."], ["Repurposer", "One video into many formats."]], GATE_PUBLIC),
      D("Community and sponsors", "Comments and deals.", [["Comment replies", "Reply drafts."], ["Sponsor tracker", "Deals and deliverables."]]),
      OPS([["Performance review", "What worked and what to make more of."]]), SECURITY] },
  newsletter: { label: "Newsletter or media", words: /newsletter|blog|substack|magazine|media|journalis|writer/i,
    departments: [
      D("Sources", "Everything worth reading, in one inbox.", [["Source reader", "Reads and summarises new sources."], ["Fact checker", "Every claim with a source."]]),
      D("Writing", "From notes to issue.", [["Outline writer", "The issue's spine."], ["Editor", "Tightens and checks voice."]], GATE_PUBLIC),
      D("Growth", "Readers who stay.", [["Growth analyst", "Opens, clicks, unsubscribes."], ["Cross-promo finder", "Partners worth swapping with."]]),
      D("Money", "Sponsors and paid tiers.", [["Sponsor pipeline", "Sponsors and their dates."]]),
      OPS(), SECURITY] },
  consulting: { label: "Consulting or freelance", words: /consult|freelanc|coach|advisor|contract work/i,
    departments: [
      D("Pipeline", "Leads to signed work.", [["Lead finder", "Who needs this now."], ["Proposal writer", "Scoped proposals."]], GATE_PUBLIC),
      D("Delivery", "Do the work well.", [["Project planner", "Milestones and dates."], ["Research helper", "Background for each engagement."], ["Deliverable checker", "Checks work against the scope."]]),
      D("Client care", "Happy clients, repeat work.", [["Status updates", "Weekly client update drafts."], ["Testimonial asker", "Asks for real testimonials."]]),
      OPS([["Invoicer", "Invoices and chasing."]]), SECURITY] },
  nonprofit: { label: "Nonprofit or community group", words: /nonprofit|non-profit|charity|volunteer|community group|foundation|church/i,
    departments: [
      D("Programs", "Deliver the mission.", [["Program tracker", "Each program's outcomes."], ["Volunteer scheduler", "Who's on when."]]),
      D("Fundraising", "Donors and grants.", [["Grant finder", "Grants that fit, with deadlines."], ["Grant writer", "Drafts applications."], ["Donor thanks", "Thank-you drafts."]], GATE_PUBLIC),
      D("Communications", "Tell the story.", [["Newsletter", "Monthly update."], ["Social posts", "Event and impact posts."]], GATE_PUBLIC),
      OPS([["Board report", "Quarterly numbers for the board."]]), SECURITY] },
  research: { label: "Research lab or study", words: /research|phd|lab\b|thesis|academic|experiment/i,
    departments: [
      D("Literature", "Know what's known.", [["Paper reader", "Summaries with citations."], ["Gap finder", "What hasn't been answered."]]),
      D("Experiments", "Design, run, record.", [["Protocol writer", "Step-by-step protocols."], ["Results logger", "Every run and its result."], ["Stats checker", "Analysis and caveats."]]),
      D("Writing", "Papers and grants.", [["Draft writer", "Section drafts from notes."], ["Reference keeper", "Citations in order."]]),
      OPS(), SECURITY] },
  software: { label: "Engineering team or side project", words: /engineer|developer|programm|coding|repo|github|side project|open source/i,
    departments: [
      D("Planning", "Know what to build next.", [["Issue triager", "Labels and priorities."], ["Spec writer", "Short specs from ideas."]]),
      D("Building", "Ship small and safe.", [["Implementer", "Smallest change that solves the task."], ["Test writer", "Tests for what changed."], ["Refactor scout", "Code that slows the team down."]]),
      D("Review and release", "Nothing broken ships.", [["PR reviewer", "First-pass review notes."], ["Release notes", "What shipped, in plain words."]]),
      D("Knowledge", "The repo explains itself.", [["Docs keeper", "README and docs current."], ["Onboarding guide", "How a newcomer gets running."]]),
      OPS([["Standup note", "Yesterday, today, blocked."]]), SECURITY] },
  student: { label: "Student", words: /student|course|class|exam|homework|university|college|school/i,
    departments: [
      D("Courses", "Every course on track.", [["Deadline tracker", "Assignments and exams by date."], ["Syllabus reader", "What each course expects."]]),
      D("Study", "Learn, don't cram.", [["Study planner", "Spaced study plan."], ["Quiz maker", "Practice questions from notes."], ["Explainer", "Explains hard topics simply."]]),
      D("Writing", "Your own work, better.", [["Outline coach", "Helps structure essays (you write them)."], ["Citation checker", "References formatted."]]),
      OPS(), SECURITY] },
  personal: { label: "Personal life and projects", words: /personal|home|family|renovat|wedding|move|fitness|health|budget|travel/i,
    departments: [
      D("Plans", "Every project broken into steps.", [["Project planner", "Steps, dates and owners."], ["Shopping and quotes", "Compare options and quotes."]]),
      D("Money", "Budget and bills.", [["Budget keeper", "Spending against plan."], ["Bill reminders", "Due dates."]], GATE_MONEY),
      D("Life admin", "Nothing forgotten.", [["Reminders", "Renewals and appointments."], ["Documents", "Where important papers are."]]),
      OPS(), SECURITY] },
};

// the best blueprint for some words about the work (a business type, a role, a description)
export function pickBlueprint(text) {
  const t = String(text || "");
  for (const [k, b] of Object.entries(BLUEPRINTS)) if (b.words.test(t)) return k;
  return null;
}
export function blueprintMap(key, name) {
  const b = BLUEPRINTS[key]; if (!b) return null;
  return { title: `${name || b.label} agent map`, business: name || b.label, summary: `Suggested by Pyrex from its ${b.label.toLowerCase()} blueprint: departments that follow the work, single-job agents, the owner's yes on anything public, paid or irreversible.`,
    basedOn: ["Pyrex's agent blueprints, after SkillTree by Altari's org-chart maps (@skilltree69, TikTok)"], center: "Pyrex (the front door: every request starts here)",
    departments: JSON.parse(JSON.stringify(b.departments)), suggested: new Date().toISOString() };
}
// A map Pyrex drafted itself (for work no blueprint covers) is cleaned to the same shape before it's shown or saved.
export function cleanMap(m, name) {
  const s = (v, n) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, n);
  const deps = (Array.isArray(m && m.departments) ? m.departments : []).slice(0, 12).map(d => ({ name: s(d.name, 60), job: s(d.job, 160), gate: s(d.gate, 120),
    agents: (Array.isArray(d.agents) ? d.agents : []).slice(0, 8).map(a => ({ name: s(a.name, 50), job: s(a.job, 160), status: ["live", "ready", "planned"].includes(a.status) ? a.status : "planned" })).filter(a => a.name) })).filter(d => d.name && d.agents.length);
  if (!deps.some(d => /security/i.test(d.name))) deps.push(JSON.parse(JSON.stringify(SECURITY)));
  return deps.length ? { title: `${s(name, 60)} agent map`, business: s(name, 60), summary: s(m.summary || "Drafted by Pyrex for this work, in the same shape as its blueprints.", 300),
    basedOn: ["Drafted by Pyrex in the shape of its agent blueprints"], center: "Pyrex (the front door)", departments: deps, suggested: new Date().toISOString() } : null;
}
export const BLUEPRINT_RULES = "An agent map: 4 to 9 departments that follow the work from first contact to repeat customer (or from idea to shipped), each with 2 to 5 single-job agents (one sentence each: the one outcome it owns), a gate on any department that publishes, contacts people or spends money (the person's yes first), always a Security department (scan outside skills before install; check our own code) and Operations (a 7 am morning page and a Monday review). Agents recommend and draft; the person approves.";
