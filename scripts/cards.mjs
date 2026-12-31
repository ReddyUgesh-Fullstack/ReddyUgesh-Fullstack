// Generates profile cards (light + dark SVGs) from live GitHub data.
// Usage: node scripts/cards.mjs            (needs GITHUB_TOKEN; optional PROFILE_TOKEN for private repos)
//        node scripts/cards.mjs --demo     (synthetic data, for local preview)
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";

const CONFIG = {
  login: process.env.GITHUB_REPOSITORY_OWNER || "ReddyUgesh-Fullstack",
  name: "M Reddy Ugesh",
  role: "Full-Stack AI Engineer | Claude Certified Architect",
  description:
    "I'm a Full-Stack AI Engineer with 2+ years of industry experience. I build AI products and agents end to end, at production grade, from the interface to the cloud deployment.",
  email: "reddyugesh25@gmail.com",
  linkedin: "https://www.linkedin.com/in/m-reddy-ugesh-575866251",
  credly: "https://www.credly.com/badges/b463e8c4-37c6-4532-9fbe-04557f5c0985",
  cert: {
    title: "Claude Certified Architect \u2013 Foundations",
    issuer: "Anthropic",
    issued: "Apr 2026",
    expires: "Apr 2027",
    blurb: "Design and build production-grade apps with Claude Code, the Agent SDK, the Claude API and MCP.",
    image: "assets/credly-badge.png",
  },
  // Always shown (skills that can't be detected from manifests); detected techs fill the rest.
  pinned: ["Azure AD", "RBAC", "JWT", "OAuth", "Playwright", "RAG", "MCP"],
  // Fallback used when nothing can be detected from your repos.
  toolkit: ["Python", "Java", "TypeScript", "Django", "FastAPI", "Express", "React", "Next.js", "Node.js", "SQL", "Docker", "Azure"],
};

// Dependency/keyword -> label. Matched against manifests found in the repo root and common sub-folders.
const TECH = [
  ["React", /"react"\s*:/], ["Next.js", /"next"\s*:/], ["Vue", /"vue"\s*:/], ["Angular", /@angular\/core/],
  ["TypeScript", /"typescript"\s*:/], ["Node.js", /"express"\s*:|"fastify"\s*:|@nestjs\/core/],
  ["Tailwind", /tailwindcss/], ["Vite", /"vite"\s*:/],
  ["Django", /\bdjango\b/], ["DRF", /djangorestframework/], ["FastAPI", /fastapi/], ["Flask", /\bflask\b/],
  ["Celery", /celery/],
  ["PostgreSQL", /psycopg|asyncpg|"pg"\s*:|postgres|sqlalchemy/], ["MongoDB", /pymongo|mongoose|mongodb|motor/],
  ["Redis", /redis/], ["MySQL", /mysql/], ["SQLite", /sqlite/],
  ["Docker", /\bfrom\s+\S+|docker/], ["Kubernetes", /kubernetes|kubectl/],
  ["Azure", /azure/], ["AWS", /boto3|aws-sdk|@aws-sdk/],
  ["Claude", /anthropic/], ["OpenAI", /openai/], ["LangChain", /langchain/], ["LlamaIndex", /llama[-_]index/],
  ["RAG", /faiss|chromadb|pinecone|qdrant|weaviate|pgvector|sentence-transformers/],
  ["Playwright", /playwright/], ["JWT", /jsonwebtoken|pyjwt|simplejwt|python-jose|\bjwt\b/],
  ["OAuth", /oauth|authlib|passport/], ["Azure AD", /msal|azure-identity|@azure\/msal|entra/],
  ["Express", /"express"\s*:/],
  ["MCP", /@modelcontextprotocol|\bmcp\b/], ["PyTorch", /\btorch\b/], ["Pandas", /pandas/],
];
const DIRS = ["", "backend/", "server/", "api/", "app/", "frontend/", "client/", "web/"];
const FILES = ["package.json", "requirements.txt", "pyproject.toml", "Dockerfile", "docker-compose.yml", "manage.py"];

const THEMES = {
  light: { bg: "#ffffff", border: "#d0d7de", text: "#1f2328", muted: "#656d76", tile: "#e6e9ed", ring: "#d8dde3", panel: "#f6f8fa", shade: 1 },
  dark: { bg: "#0d1117", border: "#30363d", text: "#e6edf3", muted: "#8d96a0", tile: "#1b222c", ring: "#2a323d", panel: "#151b23", shade: 1 },
};
const RAINBOW = ["#5b8def", "#4fb8c9", "#7ccf8a", "#d6d65a", "#f2a65a", "#ef7f8e", "#b388eb"];
const LANG_COLORS = ["#5b9df0", "#f5b84a", "#ef7f6e", "#6cc57c", "#b388eb", "#9aa0a6"];
const CHIP_COLORS = ["#6cc57c", "#f2a65a", "#5b9df0", "#ef7f8e", "#b388eb", "#4fb8c9", "#d6d65a"];
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ---------- colour helpers ----------
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (a) => "#" + a.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => { const x = hex(a), y = hex(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
const darken = (h, f) => toHex(hex(h).map((v) => v * f));
const rainbow = (t) => { const p = Math.max(0, Math.min(1, t)) * (RAINBOW.length - 1), i = Math.min(Math.floor(p), RAINBOW.length - 2); return mix(RAINBOW[i], RAINBOW[i + 1], p - i); };
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// ---------- data ----------
async function gql(query, variables, token) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-cards" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  return json.data;
}

async function load() {
  if (process.argv.includes("--demo")) {
    const days = [];
    const start = new Date(); start.setDate(start.getDate() - 364 - start.getDay());
    for (let i = 0; i < 365 + new Date().getDay() + 1; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const c = Math.random() < 0.35 ? 0 : Math.floor(Math.random() ** 2 * 30 * (0.4 + i / 365));
      days.push({ date: d.toISOString().slice(0, 10), count: c });
    }
    return { days, languages: [["Python", 5e5], ["TypeScript", 4e5], ["JavaScript", 2e5], ["CSS", 7e4], ["HTML", 4e4], ["Shell", 2e4]] };
  }
  const token = process.env.PROFILE_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN or PROFILE_TOKEN required");
  const mainQ = (aff) => `query($login:String!){user(login:$login){
    contributionsCollection{ contributionCalendar{ weeks{ contributionDays{ date contributionCount } } } }
    repositories(first:100, ownerAffiliations:${aff}, isFork:false, orderBy:{field:PUSHED_AT,direction:DESC}){
      nodes{ name owner{ login } languages(first:8, orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name } } } } } } }`;
  let user;
  try { ({ user } = await gql(mainQ("[OWNER,COLLABORATOR,ORGANIZATION_MEMBER]"), { login: CONFIG.login }, token)); }
  catch (e) { // e.g. org SSO / policy blocks the token: fall back to repos you own
    console.warn("full repo query failed, retrying with owned repos only:", String(e.message).slice(0, 200));
    ({ user } = await gql(mainQ("[OWNER]"), { login: CONFIG.login }, token));
  }
  const days = user.contributionsCollection.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays).map((d) => ({ date: d.date, count: d.contributionCount }));
  const langs = {}, tech = {};
  for (const r of user.repositories.nodes) for (const e of r.languages.edges) langs[e.node.name] = (langs[e.node.name] || 0) + e.size;
  const languages = Object.entries(langs).sort((a, b) => b[1] - a[1]);

  // Tech detection: small batches, and never fatal (cards still update if this part fails).
  const blobs = DIRS.flatMap((d, di) => FILES.map((f, fi) => `b${di}_${fi}: object(expression:"HEAD:${d}${f}"){ ... on Blob { text } }`)).join(" ");
  const repos = user.repositories.nodes.slice(0, 40);
  for (let i = 0; i < repos.length; i += 4) {
    const batch = repos.slice(i, i + 4);
    const bq = `query{ ${batch.map((r, k) => `r${k}: repository(owner:${JSON.stringify(r.owner.login)}, name:${JSON.stringify(r.name)}){ ${blobs} }`).join(" ")} }`;
    try {
      const res = await gql(bq, {}, token);
      for (const r of Object.values(res)) {
        const text = Object.entries(r || {}).filter(([, v]) => v?.text).map(([, v]) => v.text).join("\n").toLowerCase();
        for (const [label, re] of TECH) if (re.test(text)) tech[label] = (tech[label] || 0) + 1;
      }
    } catch (e) { console.warn("tech detection batch skipped:", String(e.message).slice(0, 200)); }
  }
  const detected = Object.entries(tech).sort((x, y) => y[1] - x[1]).map((e) => e[0]);
  if (detected.length) CONFIG.toolkit = [...new Set([...languages.slice(0, 4).map((l) => l[0]), ...detected])];
  return { days, languages };
}

// ---------- shared ----------
const frame = (w, h, t, title, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" font-family="${FONT}"><title>${esc(title)}</title>` +
  `<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="12" fill="${t.bg}" stroke="${t.border}"/>${body}</svg>`;

function stats(days) {
  let best = 0, run = 0;
  for (const d of days) { run = d.count > 0 ? run + 1 : 0; best = Math.max(best, run); }
  return { total: days.reduce((s, d) => s + d.count, 0), active: days.filter((d) => d.count > 0).length, best };
}

// ---------- overview: isometric skyline + donut + radar + stats ----------
function overview(t, d) {
  const W = 805, H = 452, a = 9, b = 5.1, ox = 118, oy = 112;
  const first = new Date(d.days[0].date + "T00:00:00Z").getUTCDay();
  const max = Math.max(...d.days.map((x) => x.count), 1);
  const g = 0.1; // gap inside a cell
  const P = (col, row, h = 0) => [ox + (col - row) * a, oy + (col + row) * b - h];
  const pt = (p) => p.map((v) => v.toFixed(1)).join(",");
  const cells = d.days.map((x, i) => {
    const idx = i + first;
    return { x, col: Math.floor(idx / 7), row: idx % 7, color: rainbow(i / (d.days.length - 1)) };
  }).sort((p, q) => p.col + p.row - (q.col + q.row));
  let sky = "";
  for (const c of cells) {
    const h = c.x.count > 0 ? 4 + Math.sqrt(c.x.count / max) * 64 : 1.5;
    const col = c.x.count > 0 ? c.color : t.tile;
    const c0 = c.col + g, c1 = c.col + 1 - g, r0 = c.row + g, r1 = c.row + 1 - g;
    const top = [P(c0, r0, h), P(c1, r0, h), P(c1, r1, h), P(c0, r1, h)];
    const gnd = [P(c0, r0), P(c1, r0), P(c1, r1), P(c0, r1)];
    const left = [gnd[3], gnd[2], top[2], top[3]], right = [gnd[1], gnd[2], top[2], top[1]];
    sky += `<g><polygon points="${left.map(pt).join(" ")}" fill="${darken(col, 0.74)}"/>` +
      `<polygon points="${right.map(pt).join(" ")}" fill="${darken(col, 0.56)}"/>` +
      `<polygon points="${top.map(pt).join(" ")}" fill="${col}"/><title>${c.x.date}: ${c.x.count} contributions</title></g>`;
  }

  // donut
  const total = d.languages.reduce((s, l) => s + l[1], 0) || 1;
  const top5 = d.languages.slice(0, 5), other = total - top5.reduce((s, l) => s + l[1], 0);
  const segs = other > 0 ? [...top5, ["Other", other]] : top5;
  const R = 44, C = 2 * Math.PI * R, dcx = 92, dcy = 314;
  let off = 0, ring = `<circle cx="${dcx}" cy="${dcy}" r="${R}" fill="none" stroke="${t.ring}" stroke-width="18"/>`, legend = "";
  segs.forEach(([n, s], i) => {
    const len = (s / total) * C;
    ring += `<circle cx="${dcx}" cy="${dcy}" r="${R}" fill="none" stroke="${LANG_COLORS[i]}" stroke-width="18" stroke-dasharray="${Math.max(len - 2, 0.5)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 ${dcx} ${dcy})"/>`;
    off += len;
    legend += `<rect x="166" y="${276 + i * 20}" width="9" height="9" rx="2" fill="${LANG_COLORS[i]}"/><text x="182" y="${285 + i * 20}" font-size="12" fill="${t.text}">${esc(n)} <tspan fill="${t.muted}">${Math.round((s / total) * 100)}%</tspan></text>`;
  });

  // radar (activity by weekday)
  const byDay = Array(7).fill(0);
  d.days.forEach((x) => (byDay[new Date(x.date + "T00:00:00Z").getUTCDay()] += x.count));
  const maxDay = Math.max(...byDay, 1), bestDay = byDay.indexOf(maxDay);
  const rcx = 705, rcy = 112, RR = 54, ang = (i) => ((-90 + (i * 360) / 7) * Math.PI) / 180;
  const at = (i, k) => [rcx + Math.cos(ang(i)) * RR * k, rcy + Math.sin(ang(i)) * RR * k];
  let radar = [1 / 3, 2 / 3, 1].map((k) => `<polygon points="${DAYS.map((_, i) => pt(at(i, k))).join(" ")}" fill="none" stroke="${t.ring}"/>`).join("");
  radar += DAYS.map((_, i) => `<line x1="${rcx}" y1="${rcy}" x2="${at(i, 1)[0].toFixed(1)}" y2="${at(i, 1)[1].toFixed(1)}" stroke="${t.ring}"/>`).join("");
  radar += `<polygon points="${byDay.map((v, i) => pt(at(i, v / maxDay))).join(" ")}" fill="${RAINBOW[5]}" fill-opacity=".28" stroke="${RAINBOW[5]}" stroke-width="1.6" stroke-linejoin="round"/>`;
  radar += DAYS.map((n, i) => { const [x, y] = at(i, 1.3); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" font-size="10.5" text-anchor="middle" fill="${i === bestDay ? RAINBOW[4] : t.muted}">${n}</text>`; }).join("");
  radar += `<text x="${rcx}" y="${rcy + RR + 40}" font-size="12" font-weight="600" text-anchor="middle" fill="${RAINBOW[4]}">Busiest: ${DAYS[bestDay]} \u00b7 ${byDay[bestDay]}</text>`;

  const s = stats(d.days);
  const stat = (x, num, label) => `<text x="${x}" y="${H - 26}" font-size="24" font-weight="700" fill="${t.text}">${num.toLocaleString("en-US")}</text><text x="${x}" y="${H - 10}" font-size="11" fill="${t.muted}">${label}</text>`;
  const now = new Date().toISOString().slice(0, 16).replace("T", " ");
  const body =
    `<text x="24" y="42" font-size="23" font-weight="700" fill="${t.text}">${esc(CONFIG.name)}</text>` +
    `<text x="24" y="62" font-size="13" fill="${t.muted}">${esc(CONFIG.role)}</text>` +
    sky + ring + legend + radar +
    stat(24, s.total, "contributions \u00b7 public + private") + stat(250, s.active, "active days") + stat(360, s.best, "days, best streak") +
    `<text x="${W - 24}" y="${H - 12}" font-size="10" text-anchor="end" fill="${t.muted}">live \u00b7 updated ${now} UTC</text>`;
  return frame(W, H, t, `${CONFIG.name}, ${CONFIG.role}: 3D contribution skyline, languages, weekday activity and streaks`, body);
}

// ---------- month by month ----------
function monthsCard(t, d) {
  const W = 400, H = 240;
  const map = new Map();
  d.days.forEach((x) => { const k = x.date.slice(0, 7); map.set(k, (map.get(k) || 0) + x.count); });
  const list = [...map.entries()].slice(-12), max = Math.max(...list.map((e) => e[1]), 1);
  const bars = list.map(([k, v], i) => {
    const h = Math.max(3, Math.round((v / max) * 142)), x = 22 + i * 30.5, c = rainbow(i / Math.max(list.length - 1, 1));
    return `<rect x="${x}" y="${202 - h}" width="22" height="${h}" rx="4" fill="${c}"><title>${k}: ${v}</title></rect>` +
      `<text x="${x + 11}" y="${198 - h}" font-size="9.5" font-weight="600" text-anchor="middle" fill="${c}">${v}</text>` +
      `<text x="${x + 11}" y="220" font-size="9.5" text-anchor="middle" fill="${t.muted}">${MONTHS[+k.slice(5) - 1]}</text>`;
  }).join("");
  return frame(W, H, t, "GitHub contributions per month over the past 12 months",
    `<text x="22" y="30" font-size="14" font-weight="700" fill="${t.text}">Month by month</text>` + bars);
}

// ---------- toolkit ----------
function toolkitCard(t) {
  const W = 400, H = 240;
  let x = 22, y = 48, out = "";
  for (const s of CONFIG.toolkit) {
    const w = s.length * 7.2 + 22, c = CHIP_COLORS[hash(s) % CHIP_COLORS.length];
    if (x + w > W - 16) { x = 22; y += 34; }
    if (y > H - 34) break;
    out += `<rect x="${x}" y="${y}" width="${w.toFixed(1)}" height="26" rx="8" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-opacity=".55"/>` +
      `<text x="${(x + w / 2).toFixed(1)}" y="${y + 17}" font-size="12" font-weight="600" text-anchor="middle" fill="${t.text}">${esc(s)}</text>`;
    x += w + 8;
  }
  return frame(W, H, t, `I work with ${CONFIG.toolkit.join(", ")}`,
    `<text x="22" y="30" font-size="14" font-weight="700" fill="${t.text}">What I work with</text>` + out);
}

// ---------- certification ----------
function certCard(t) {
  const W = 805, H = 130, c = CONFIG.cert;
  const img = existsSync(c.image)
    ? `<image x="14" y="8" width="198" height="104" href="data:image/png;base64,${readFileSync(c.image).toString("base64")}"/>` : "";
  const lines = [""];
  for (const w of c.blurb.split(" ")) { if ((lines.at(-1) + " " + w).length > 78) lines.push(w); else lines[lines.length - 1] += (lines.at(-1) ? " " : "") + w; }
  const blurb = lines.map((l, i) => `<text x="230" y="${84 + i * 17}" font-size="12" fill="${t.muted}">${esc(l)}</text>`).join("");
  return frame(W, H, t, `${c.title}, issued by ${c.issuer}`, img +
    `<text x="230" y="34" font-size="11" font-weight="700" letter-spacing="1" fill="${RAINBOW[4]}">CERTIFICATION</text>` +
    `<text x="230" y="58" font-size="18" font-weight="700" fill="${t.text}">${esc(c.title)}</text>` + blurb +
    `<text x="${W - 24}" y="34" font-size="11" text-anchor="end" fill="${t.muted}">${esc(c.issuer)} \u00b7 Issued ${esc(c.issued)} \u00b7 Valid to ${esc(c.expires)}</text>`);
}

// README is regenerated each run; ?v= busts GitHub's image cache so the cards are never stale.
function readme(v) {
  const pic = (name, w, alt) => `<picture><source media="(prefers-color-scheme: dark)" srcset="./cards/${name}-dark.svg?v=${v}"><img src="./cards/${name}-light.svg?v=${v}" width="${w}" alt="${esc(alt)}"></picture>`;
  return `${pic("overview", 805, `${CONFIG.name}, ${CONFIG.role}. A 3D skyline of the past year of GitHub contributions across public and private work, with languages, activity by weekday and streaks. Updated hourly.`)}

[Email](mailto:${CONFIG.email}) \u00b7 [LinkedIn](${CONFIG.linkedin}) \u00b7 [Certification](${CONFIG.credly})

${CONFIG.description}

### What I do

- Build responsive front ends with React and Next.js
- Develop scalable back-end services in Python, Java, and Node.js using FastAPI, Django, and Express
- Design and optimize SQL databases and data models
- Integrate LLMs into real products, including prompt design, structured outputs, and streaming
- Build RAG pipelines and tool-using AI agents over MCP
- Secure apps with Azure AD, OAuth, JWT, and role-based access control (RBAC)
- Test end to end with Playwright
- Containerize with Docker and deploy on Azure cloud

### What I focus on

I focus on what makes AI hold up in production: clean APIs, evaluation, reliability, and cost and latency under real traffic.

### \u{1F6E0}\uFE0F Tech Stack

| Area | Technologies |
|---|---|
| Front end | React, Next.js |
| Back end | Python, Java, Node.js, FastAPI, Django, Express |
| Database | SQL |
| AI / LLM | LLM integration, RAG, AI agents, MCP |
| Auth & security | Azure AD, OAuth, JWT, RBAC |
| Testing | Playwright |
| Cloud / DevOps | Azure, Docker |

\u{1F3C5} Claude Certified Architect<br>
\u{1F52D} Currently building: production AI agents and RAG systems

${pic("months", 400, "GitHub contributions per month over the past 12 months")}
${pic("toolkit", 400, "Technologies detected across my repositories")}

<a href="${CONFIG.credly}">${pic("cert", 805, `${CONFIG.cert.title}, issued by ${CONFIG.cert.issuer}`)}</a>
`;
}

const data = await load();
CONFIG.toolkit = [...new Set([...CONFIG.pinned, ...CONFIG.toolkit])].slice(0, 20);
mkdirSync("cards", { recursive: true });
for (const [mode, t] of Object.entries(THEMES)) {
  writeFileSync(`cards/overview-${mode}.svg`, overview(t, data));
  writeFileSync(`cards/months-${mode}.svg`, monthsCard(t, data));
  writeFileSync(`cards/toolkit-${mode}.svg`, toolkitCard(t));
  writeFileSync(`cards/cert-${mode}.svg`, certCard(t));
}
writeFileSync("README.md", readme(Date.now().toString(36)));
console.log(`cards written (${data.days.length} days, ${data.languages.length} languages, toolkit: ${CONFIG.toolkit.join(", ")})`);
