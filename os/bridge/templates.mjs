// Role templates for the starter edition: what Pyrex tracks for a kind of work. A template sets the words
// (a realtor has deals, an analyst has requests), the board each project gets (stages, fields, the numbers
// worth watching), an optional money ledger, the Workstation tabs, the milestones a project moves through,
// and what the intel brief watches. Pyrex picks one from what the person tells it; they can change it any time.
// Everything here is declarative (plain data), so the page can use it as it is.
//
// KPI rules: { count: [stages] } counts cards in those stages; { sum: "field", stages } adds a number field;
// { sumProduct: ["a", "b"], div, stages } adds a × b ÷ div; { avgMargin: ["cost", "price"], stages } averages
// (price − cost) ÷ price; { overdue: true } counts cards whose next date has passed. "money" shows dollars.

const B = (title, noun, like, stages, fields, kpis) => ({ title, noun, like, stages, fields, kpis });
const NEXT = [["next", "Next step", "text"], ["nextDate", "Next date", "date"]];

export const TEMPLATES = {
  general: {
    label: "General", who: "anyone: a mix of projects, work and life admin",
    noun: "project", nouns: "projects", place: "Where you work",
    board: B("Tasks", "task", "a simple task board", ["To do", "This week", "Doing", "Waiting", "Done"],
      [["name", "Task", "text"], ["area", "Area", "text"], ...NEXT],
      [{ label: "Doing", count: ["Doing"] }, { label: "This week", count: ["This week"] }, { label: "Overdue", overdue: true }]),
    money: null,
    milestones: ["Idea", "Planned", "Started", "Halfway", "Finishing", "Done"],
    intel: "news and tools that matter to the person's projects",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research"],
  },
  software: {
    label: "Software engineer", who: "developers: work tickets, side projects, open source",
    noun: "project", nouns: "projects", place: "Where you build",
    board: B("Work items", "item", "a ticket board: backlog to shipped", ["Backlog", "This sprint", "In progress", "In review", "Shipped"],
      [["name", "Item", "text"], ["type", "Type (feature, bug, chore)", "text"], ["points", "Points", "num"], ...NEXT],
      [{ label: "In progress", count: ["In progress", "In review"] }, { label: "Shipped", count: ["Shipped"] }, { label: "Points shipped", sum: "points", stages: ["Shipped"] }, { label: "Overdue", overdue: true }]),
    money: null,
    milestones: ["Idea", "Design", "Build", "Review", "Shipped", "Maintained"],
    intel: "releases, security advisories and changes in the tools and languages the person uses",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  data: {
    label: "Data analyst", who: "analysts and data scientists: requests, datasets, dashboards, models",
    noun: "project", nouns: "projects", place: "Where you work",
    board: B("Requests", "request", "an analytics intake board: question to delivered insight", ["Intake", "Scoping", "Exploring", "Building", "Review", "Delivered"],
      [["name", "Request", "text"], ["team", "For (team)", "text"], ["source", "Data source", "text"], ["impact", "Impact (1-5)", "num"], ...NEXT],
      [{ label: "Open requests", count: ["Intake", "Scoping", "Exploring", "Building", "Review"] }, { label: "Delivered", count: ["Delivered"] },
        { label: "High impact open", count: ["Intake", "Scoping", "Exploring", "Building", "Review"], min: ["impact", 4] }, { label: "Overdue", overdue: true }]),
    money: null,
    milestones: ["Question", "Data found", "Cleaned", "Analysed", "Shared", "Adopted"],
    intel: "changes in the person's data tools (SQL engines, BI tools, Python libraries), methods and industry data",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  realtor: {
    label: "Realtor", who: "real estate agents: listings, buyers, deals in the pipeline",
    noun: "listing", nouns: "listings", place: "Your market",
    board: B("Deals", "deal", "a deal pipeline: lead to closed", ["Lead", "Showing", "Offer", "Conditional", "Firm", "Closed", "Lost"],
      [["name", "Property or client (no personal details)", "text"], ["side", "Buyer or seller", "text"], ["price", "Price $", "num"], ["commission", "Commission %", "num"], ...NEXT],
      [{ label: "Active deals", count: ["Showing", "Offer", "Conditional", "Firm"] }, { label: "Pipeline value", sum: "price", stages: ["Offer", "Conditional", "Firm"], money: true },
        { label: "Expected commission", sumProduct: ["price", "commission"], div: 100, stages: ["Conditional", "Firm"], money: true }, { label: "Closed", count: ["Closed"] }]),
    money: { in: ["Commission", "Referral fee", "Other"], out: ["Marketing", "Brokerage fees", "Staging", "Photos and video", "Licences and dues", "Car", "Other"] },
    milestones: ["Listed", "Showings", "Offer", "Conditions", "Firm", "Closed"],
    intel: "the person's local housing market: rates, inventory, prices, and rule changes for agents",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  smallbiz: {
    label: "Small business owner", who: "owners: customers, sales, the books",
    noun: "business", nouns: "businesses", place: "Where you do business",
    board: B("Customers and jobs", "job", "a jobs pipeline: lead to paid", ["Lead", "Quoted", "Booked", "In progress", "Done", "Paid", "Lost"],
      [["name", "Customer or job (business name only)", "text"], ["value", "Value $", "num"], ...NEXT],
      [{ label: "Open jobs", count: ["Booked", "In progress"] }, { label: "Quoted value", sum: "value", stages: ["Quoted"], money: true }, { label: "To invoice", count: ["Done"] }, { label: "Overdue", overdue: true }]),
    money: { in: ["Sales", "Services", "Other"], out: ["Supplies", "Rent", "Wages", "Marketing", "Software", "Fees", "Other"] },
    milestones: ["Idea", "Set up", "First customer", "Repeat customers", "Profitable", "Growing"],
    intel: "the person's industry and local market: rules, competitors, costs and tools",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  agency: {
    label: "Freelancer or agency", who: "client work: proposals, retainers, delivery",
    noun: "client area", nouns: "client areas", place: "Where your clients are",
    board: B("Clients and pipeline", "client", "a client pipeline: lead to retainer", ["Lead", "Call booked", "Proposal sent", "Won", "Active", "Paused", "Lost"],
      [["name", "Client (business name only)", "text"], ["service", "Service", "text"], ["value", "Monthly $", "num"], ...NEXT],
      [{ label: "Active clients", count: ["Won", "Active"] }, { label: "Monthly retainers", sum: "value", stages: ["Won", "Active"], money: true }, { label: "Proposals out", count: ["Proposal sent"] }, { label: "Overdue", overdue: true }]),
    money: { in: ["Retainer", "Project", "Other"], out: ["Software", "Contractors", "Ads", "Fees", "Other"] },
    milestones: ["Offer", "First client", "Delivering", "Retained", "Referrals", "Full"],
    intel: "the person's service area: platform changes, pricing, tools and competitors",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  ecommerce: {
    label: "Online store", who: "e-commerce sellers: products, suppliers, ads, profit",
    noun: "store", nouns: "stores", place: "Where you sell",
    board: B("Products", "product", "a product board: idea to live", ["Idea", "Sample ordered", "Sample received", "Approved", "Live", "Dropped"],
      [["name", "Product", "text"], ["supplier", "Supplier", "text"], ["cost", "Landed cost $", "num"], ["price", "Sell price $", "num"], ...NEXT],
      [{ label: "Live products", count: ["Live"] }, { label: "Avg margin", avgMargin: ["cost", "price"], stages: ["Approved", "Live"] }, { label: "Testing", count: ["Sample ordered", "Sample received"] }]),
    money: { in: ["Sales"], out: ["Product cost", "Ad spend", "Payment fees", "Shipping", "Refunds", "Apps and tools", "Other"], ecom: true },
    milestones: ["Niche", "Product", "Store built", "Launched", "First sale", "Scaling"],
    intel: "the person's store platform, ad platforms, suppliers and product trends",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  creator: {
    label: "Creator", who: "YouTube, TikTok, podcasts, newsletters: ideas to published, sponsors",
    noun: "channel", nouns: "channels", place: "Where your audience is",
    board: B("Content", "piece", "a content board: idea to published", ["Idea", "Scripted", "Filmed", "Edited", "Scheduled", "Published"],
      [["name", "Title", "text"], ["platform", "Platform", "text"], ["views", "Views", "num"], ...NEXT],
      [{ label: "In production", count: ["Scripted", "Filmed", "Edited"] }, { label: "Published", count: ["Published"] }, { label: "Views logged", sum: "views", stages: ["Published"] }]),
    money: { in: ["Ad revenue", "Sponsorship", "Affiliate", "Other"], out: ["Gear", "Software", "Editing", "Other"] },
    milestones: ["Idea", "First upload", "Weekly rhythm", "Monetised", "Sponsors", "Team"],
    intel: "platform policy changes, trends in the person's niche, and tools for making content",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  student: {
    label: "Student", who: "courses, assignments, exams, study projects",
    noun: "course", nouns: "courses", place: "Where you study",
    board: B("Assignments", "assignment", "an assignment board: set to graded", ["Set", "Started", "Draft done", "Submitted", "Graded"],
      [["name", "Assignment", "text"], ["weight", "Weight %", "num"], ["grade", "Grade %", "num"], ...NEXT],
      [{ label: "Due soon", count: ["Set", "Started", "Draft done"] }, { label: "Submitted", count: ["Submitted", "Graded"] }, { label: "Overdue", overdue: true }]),
    money: null,
    milestones: ["Enrolled", "Midterm", "Projects", "Finals", "Done"],
    intel: "the person's field of study: new research, tools and opportunities",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research"],
  },
  research: {
    label: "Researcher", who: "papers, experiments, grants",
    noun: "project", nouns: "projects", place: "Where you work",
    board: B("Experiments and papers", "item", "a research board: question to published", ["Question", "Reading", "Experiment", "Analysis", "Writing", "Submitted", "Published"],
      [["name", "Item", "text"], ["venue", "Venue or journal", "text"], ...NEXT],
      [{ label: "Active", count: ["Reading", "Experiment", "Analysis", "Writing"] }, { label: "Submitted", count: ["Submitted"] }, { label: "Published", count: ["Published"] }]),
    money: null,
    milestones: ["Question", "Method", "Data", "Results", "Paper", "Published"],
    intel: "new papers, datasets and tools in the person's field",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  sales: {
    label: "Sales", who: "account executives and reps: accounts, deals, quota",
    noun: "territory", nouns: "territories", place: "Your territory",
    board: B("Deals", "deal", "a sales pipeline: prospect to closed", ["Prospect", "Discovery", "Demo", "Proposal", "Negotiation", "Closed won", "Closed lost"],
      [["name", "Account (company name)", "text"], ["value", "Deal value $", "num"], ["prob", "Probability %", "num"], ...NEXT],
      [{ label: "Open deals", count: ["Discovery", "Demo", "Proposal", "Negotiation"] }, { label: "Weighted pipeline", sumProduct: ["value", "prob"], div: 100, stages: ["Discovery", "Demo", "Proposal", "Negotiation"], money: true },
        { label: "Won", sum: "value", stages: ["Closed won"], money: true }, { label: "Overdue", overdue: true }]),
    money: null,
    milestones: ["Territory mapped", "Pipeline built", "First close", "On quota", "Over quota"],
    intel: "the person's buyers' industry and their competitors' moves",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  fashion: {
    label: "Clothing brand", who: "apparel and accessories: designs, samples, drops, stock",
    noun: "brand", nouns: "brands", place: "Where you sell",
    board: B("Designs and drops", "design", "a product board: idea to in stock", ["Idea", "Designed", "Sample ordered", "Sample approved", "In production", "In stock", "Sold out"],
      [["name", "Design or item", "text"], ["drop", "Drop or collection", "text"], ["cost", "Unit cost $", "num"], ["price", "Price $", "num"], ["units", "Units", "num"], ...NEXT],
      [{ label: "In stock", count: ["In stock"] }, { label: "Avg margin", avgMargin: ["cost", "price"], stages: ["Sample approved", "In production", "In stock"] }, { label: "In production", count: ["Sample ordered", "In production"] }, { label: "Overdue", overdue: true }]),
    money: { in: ["Sales", "Wholesale", "Other"], out: ["Production", "Samples", "Shipping", "Ad spend", "Packaging", "Photography", "Fees", "Other"], ecom: true },
    milestones: ["Concept", "First samples", "Store built", "First drop", "Repeat buyers", "Wholesale"],
    intel: "the person's fashion niche: trends, suppliers, platform and ad rules",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  trades: {
    label: "Trades or local service", who: "plumbers, electricians, cleaners, salons, contractors: quotes, jobs, reviews",
    noun: "business", nouns: "businesses", place: "Your service area",
    board: B("Jobs", "job", "a jobs board: inquiry to paid", ["Inquiry", "Quoted", "Booked", "In progress", "Done", "Invoiced", "Paid", "Lost"],
      [["name", "Job (customer's business or street, no contact details)", "text"], ["value", "Quote $", "num"], ...NEXT],
      [{ label: "Booked", count: ["Booked", "In progress"] }, { label: "Quotes out", sum: "value", stages: ["Quoted"], money: true }, { label: "Unpaid", sum: "value", stages: ["Done", "Invoiced"], money: true }, { label: "Overdue", overdue: true }]),
    money: { in: ["Jobs", "Other"], out: ["Materials", "Fuel", "Tools", "Insurance", "Marketing", "Subcontractors", "Other"] },
    milestones: ["Licensed", "First jobs", "Reviews coming in", "Booked out", "Hiring"],
    intel: "the person's trade and area: rules, prices of materials, local demand",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  restaurant: {
    label: "Restaurant or food", who: "restaurants, cafés, bakeries, food trucks, catering",
    noun: "location", nouns: "locations", place: "Where you serve",
    board: B("Menu and events", "item", "a menu and events board: idea to on the menu", ["Idea", "Testing", "Costed", "On the menu", "Retired"],
      [["name", "Dish or event", "text"], ["cost", "Plate cost $", "num"], ["price", "Price $", "num"], ...NEXT],
      [{ label: "On the menu", count: ["On the menu"] }, { label: "Avg food margin", avgMargin: ["cost", "price"], stages: ["Costed", "On the menu"] }, { label: "Testing", count: ["Testing"] }]),
    money: { in: ["Sales", "Catering", "Delivery apps", "Other"], out: ["Food cost", "Wages", "Rent", "Utilities", "Delivery fees", "Marketing", "Other"] },
    milestones: ["Concept", "Location", "Opening", "Regulars", "Profitable", "Second location"],
    intel: "the local food scene, supplier prices, health rules and delivery platforms",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  health: {
    label: "Health or wellness practice", who: "clinics, therapists, coaches, trainers (no patient details in Pyrex)",
    noun: "practice", nouns: "practices", place: "Where you practise",
    board: B("Services and programs", "item", "a services board: idea to running", ["Idea", "Designing", "Pilot", "Running", "Paused"],
      [["name", "Service or program", "text"], ["price", "Price $", "num"], ["clients", "Clients (count only)", "num"], ...NEXT],
      [{ label: "Running", count: ["Running"] }, { label: "Clients in programs", sum: "clients", stages: ["Pilot", "Running"] }, { label: "Overdue", overdue: true }]),
    money: { in: ["Sessions", "Programs", "Products", "Other"], out: ["Rent", "Equipment", "Insurance", "Software", "Marketing", "Other"] },
    milestones: ["Qualified", "Opened", "Full schedule", "Programs", "Team"],
    intel: "the person's field: practice rules, research and tools (never patient data)",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  legal: {
    label: "Legal or professional services", who: "lawyers, accountants, consultants: matters, deadlines, billing",
    noun: "practice area", nouns: "practice areas", place: "Where you practise",
    board: B("Matters", "matter", "a matter board: intake to closed (matter names only, no client details)", ["Intake", "Engaged", "In progress", "Waiting on others", "Review", "Closed"],
      [["name", "Matter (code or short name)", "text"], ["hours", "Hours", "num"], ["fee", "Fee $", "num"], ...NEXT],
      [{ label: "Open matters", count: ["Engaged", "In progress", "Waiting on others", "Review"] }, { label: "Hours logged", sum: "hours" }, { label: "Billed", sum: "fee", stages: ["Closed"], money: true }, { label: "Overdue", overdue: true }]),
    money: { in: ["Fees", "Retainers", "Other"], out: ["Software", "Insurance", "Dues", "Rent", "Other"] },
    milestones: ["Set up", "First clients", "Steady book", "Specialised", "Team"],
    intel: "rule and regulation changes in the person's field and jurisdiction",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  product: {
    label: "Product manager or designer", who: "PMs, designers: discovery, specs, launches",
    noun: "product area", nouns: "product areas", place: "Where you work",
    board: B("Roadmap", "item", "a roadmap: discovery to launched", ["Discovery", "Defined", "Designing", "Building", "Launched", "Measuring"],
      [["name", "Feature or bet", "text"], ["impact", "Impact (1-5)", "num"], ["confidence", "Confidence (1-5)", "num"], ...NEXT],
      [{ label: "In flight", count: ["Designing", "Building"] }, { label: "Launched", count: ["Launched", "Measuring"] }, { label: "High impact open", count: ["Discovery", "Defined", "Designing", "Building"], min: ["impact", 4] }]),
    money: null,
    milestones: ["Problem", "Discovery", "Spec", "Build", "Launch", "Measured"],
    intel: "product practice, competitor launches and the tools the person uses",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  recruiter: {
    label: "Recruiter or HR", who: "roles to fill and candidates moving through (no personal details in Pyrex)",
    noun: "role", nouns: "roles", place: "Where you hire",
    board: B("Pipeline", "candidate", "a hiring pipeline: sourced to hired (initials or a code, never contact details)", ["Sourced", "Screen", "Interview", "Final", "Offer", "Hired", "Closed"],
      [["name", "Candidate code and role", "text"], ["fee", "Fee $", "num"], ...NEXT],
      [{ label: "In process", count: ["Screen", "Interview", "Final"] }, { label: "Offers out", count: ["Offer"] }, { label: "Hired", count: ["Hired"] }, { label: "Overdue", overdue: true }]),
    money: { in: ["Placement fees", "Retainers", "Other"], out: ["Job boards", "Software", "Other"] },
    milestones: ["Role opened", "Shortlist", "Interviews", "Offer", "Filled"],
    intel: "the person's hiring market: pay, demand and rules",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  events: {
    label: "Event planner", who: "weddings, conferences, parties: vendors, timelines, budgets",
    noun: "event", nouns: "events", place: "Where your events are",
    board: B("Tasks and vendors", "task", "an event board: to book to confirmed", ["To book", "Quotes in", "Booked", "Confirmed", "Done"],
      [["name", "Task or vendor (business name)", "text"], ["cost", "Cost $", "num"], ...NEXT],
      [{ label: "Confirmed", count: ["Confirmed", "Done"] }, { label: "Committed spend", sum: "cost", stages: ["Booked", "Confirmed", "Done"], money: true }, { label: "Overdue", overdue: true }]),
    money: { in: ["Client payments", "Deposits", "Other"], out: ["Venue", "Catering", "Vendors", "Decor", "Travel", "Other"] },
    milestones: ["Brief", "Venue", "Vendors", "Final details", "Event day", "Wrap-up"],
    intel: "venues, vendors and trends for the person's kind of events",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
  teacher: {
    label: "Teacher or educator", who: "classes, units, grading, courses you teach",
    noun: "class", nouns: "classes", place: "Where you teach",
    board: B("Units and lessons", "lesson", "a lesson board: plan to taught", ["To plan", "Planned", "Materials ready", "Taught", "Graded"],
      [["name", "Unit or lesson", "text"], ["week", "Week", "num"], ...NEXT],
      [{ label: "Ready to teach", count: ["Materials ready"] }, { label: "Taught", count: ["Taught", "Graded"] }, { label: "Overdue", overdue: true }]),
    money: null,
    milestones: ["Term planned", "First units", "Midterm", "Final units", "Report cards"],
    intel: "teaching methods, curriculum changes and classroom tools",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research"],
  },
  finance: {
    label: "Finance or accounting", who: "bookkeepers, accountants, analysts: closes, filings, models",
    noun: "client book", nouns: "client books", place: "Where you work",
    board: B("Deadlines and filings", "item", "a deadlines board: to do to filed", ["To do", "Gathering", "Preparing", "Review", "Filed or delivered"],
      [["name", "Filing, close or model (no client details)", "text"], ["due", "Due date", "date"], ["hours", "Hours", "num"], ...NEXT],
      [{ label: "Open", count: ["To do", "Gathering", "Preparing", "Review"] }, { label: "Delivered", count: ["Filed or delivered"] }, { label: "Overdue", overdue: true }]),
    money: { in: ["Fees", "Other"], out: ["Software", "Dues", "Other"] },
    milestones: ["Set up", "Monthly rhythm", "Year-end", "Filed"],
    intel: "tax and accounting rule changes in the person's jurisdiction",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"],
  },
};

// A template Pyrex drafted for work no preset fits (owner, Dec 4): cleaned to the same shape, every rule checked,
// before it's shown on a card or saved in the profile.
export function cleanTemplate(t) {
  const s = (v, n) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, n);
  if (!t || typeof t !== "object" || !t.board) return null;
  const stages = (Array.isArray(t.board.stages) ? t.board.stages : []).map(x => s(x, 40)).filter(Boolean).slice(0, 9);
  if (stages.length < 3) return null;
  const used = new Set(["stage", "id", "at", "updated", "dataset", "action", "kind", "store", "email", "phone", "mobile", "cell", "address", "contact", "ssn", "sin", "password", "dob", "birthday"]);
  const fields = [["name", s((t.board.fields || []).find(f => f[0] === "name")?.[1] || "Name", 50), "text"]];
  for (const f of (Array.isArray(t.board.fields) ? t.board.fields : [])) {
    if (!Array.isArray(f)) continue; const k = s(f[0], 20).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!k || k === "name" || used.has(k) || fields.some(x => x[0] === k)) continue;
    fields.push([k, s(f[1], 50) || k, ["num", "date"].includes(f[2]) ? f[2] : "text"]); if (fields.length >= 6) break;
  }
  if (!fields.some(f => f[0] === "next")) fields.push(["next", "Next step", "text"]);
  if (!fields.some(f => f[0] === "nextDate")) fields.push(["nextDate", "Next date", "date"]);
  const nums = fields.filter(f => f[2] === "num").map(f => f[0]);
  const kpis = (Array.isArray(t.board.kpis) ? t.board.kpis : []).slice(0, 4).map(k => {
    const label = s(k.label, 40), st = (a) => Array.isArray(a) ? a.filter(x => stages.includes(x)) : undefined;
    if (!label) return null;
    if (k.count) return { label, count: st(k.count) };
    if (k.sum && nums.includes(k.sum)) return { label, sum: k.sum, stages: st(k.stages), money: !!k.money };
    if (k.overdue) return { label, overdue: true };
    return null;
  }).filter(k => k && (!k.count || k.count.length));
  if (!kpis.length) kpis.push({ label: "Active", count: stages.slice(1, -1) }, { label: "Overdue", overdue: true });
  const list = (a, n) => (Array.isArray(a) ? a : []).map(x => s(x, 30)).filter(Boolean).slice(0, n);
  const money = t.money && (list(t.money.in, 8).length || list(t.money.out, 10).length) ? { in: list(t.money.in, 8).length ? list(t.money.in, 8) : ["Income"], out: list(t.money.out, 10).length ? list(t.money.out, 10) : ["Costs"] } : null;
  return { label: s(t.label, 40) || "Custom", who: s(t.who, 120), noun: s(t.noun, 30).toLowerCase() || "project", nouns: s(t.nouns, 30).toLowerCase() || "projects", place: s(t.place, 40) || "Where you work",
    board: { title: s(t.board.title, 40) || "Board", noun: s(t.board.noun, 30) || "item", like: s(t.board.like, 120) || "a board", stages, fields, kpis },
    money, milestones: list(t.milestones, 8).length >= 3 ? list(t.milestones, 8) : ["Start", "Underway", "Done"], intel: s(t.intel, 200) || "news that matters to this work",
    routines: ["morning-page", "plan-today", "weekly-review", "deep-research", "project-update"], custom: true };
}
export const TEMPLATE_RULES = `A role template: label, who (one line), noun and nouns (what one project is called), place, board {title, noun, like, stages (4 to 8, in order, the last one or two are finished states), fields [[key,label,"text"|"num"|"date"]] (up to 5 besides name, next step and next date; never personal contact details), kpis [{label, count:[stages]} | {label, sum:"<num field>", stages, money:true|false} | {label, overdue:true}]}, money {in:[...], out:[...]} or null, milestones (4 to 7), intel (what news to watch).`;

// the Workstation tabs a project gets from its template
export function tabsFor(t, custom = {}) {
  const T = custom[t] || TEMPLATES[t] || TEMPLATES.general;
  return [["overview", "Overview"], ["board", T.board.title], ...(T.money ? [["money", "Money"]] : []), ["activity", "Activity"], ["docs", "Notes and docs"], ["skills", "Skills"], ["agents", "Agents"]];
}
// a few words that pick a template from what someone says they do
export const ROLE_WORDS = [
  [/realt|real estate|broker|listing agent/i, "realtor"], [/data (analyst|scien|engineer)|analytics|\bbi\b|dashboards?|sql/i, "data"],
  [/software|developer|programmer|engineer|computer science|\bdev\b|coding/i, "software"], [/shopify|e-?commerce|dropship|online store/i, "ecommerce"],
  [/youtube|tiktok|creator|podcast|newsletter|streamer/i, "creator"], [/freelanc|agency|consultan/i, "agency"], [/student|university|college|school/i, "student"],
  [/cloth|apparel|fashion|streetwear|merch/i, "fashion"], [/restaurant|cafe|café|bakery|food truck|catering/i, "restaurant"], [/plumb|electric|roofer|landscap|cleaning|hvac|contractor|handyman|salon|barber/i, "trades"],
  [/clinic|dentist|therap|physio|chiro|personal trainer|coach(ing)? clients|wellness/i, "health"], [/lawyer|attorney|paralegal|law firm|accountant|bookkeep|cpa\b/i, "legal"],
  [/product manager|\bpm\b|ux|ui designer|product designer/i, "product"], [/recruit|talent|\bhr\b|human resources/i, "recruiter"], [/event planner|wedding planner|conference/i, "events"],
  [/teacher|educator|tutor|instructor/i, "teacher"], [/financ|accounting|tax/i, "finance"],
  [/research|phd|lab\b|professor/i, "research"], [/sales|account executive|\bsdr\b|\bbdr\b/i, "sales"], [/small business|owner|shop/i, "smallbiz"],
];
export const roleFrom = (text) => { for (const [re, k] of ROLE_WORDS) if (re.test(text || "")) return k; return null; };
