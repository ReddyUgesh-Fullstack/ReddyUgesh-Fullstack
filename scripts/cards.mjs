// Generates profile cards (light + dark SVGs) from GitHub contribution data.
// Usage: node scripts/cards.mjs            (needs GITHUB_TOKEN; optional PROFILE_TOKEN)
//        node scripts/cards.mjs --demo     (synthetic data, for local preview)
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";

const CONFIG = {
  login: process.env.GITHUB_REPOSITORY_OWNER || "ReddyUgesh-Fullstack",
  name: "M Reddy Ugesh",
  role: "Fullstack AI Engineer",
  cert: {
    title: "Claude Certified Architect \u2013 Foundations",
    issuer: "Anthropic",
    issued: "Apr 2026",
    expires: "Apr 2027",
    blurb: "Design and build production-grade apps with Claude Code, the Agent SDK, the Claude API and MCP.",
    url: "https://www.credly.com/badges/b463e8c4-37c6-4532-9fbe-04557f5c0985",
    image: "assets/credly-badge.png",
  },
  // Fallback / used when nothing can be detected from your repos.
  toolkit: ["Python", "FastAPI", "TypeScript", "React", "Node.js", "PostgreSQL", "Docker", "Azure", "RAG", "MCP"],
};

const THEMES = {
  light: {
    bg: "#ffffff", border: "#d0d7de", text: "#1f2328", muted: "#656d76",
    levels: ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"], accent: "#216e39", chip: "#f6f8fa",
  },
  dark: {
    bg: "#0d1117", border: "#30363d", text: "#e6edf3", muted: "#8d96a0",
    levels: ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"], accent: "#39d353", chip: "#161b22",
  },
};
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Dependency/keyword -> label. Matched against package.json, requirements, pyproject, Dockerfile, compose.
const TECH = [
  ["React", /"react"/], ["Next.js", /"next"/], ["Vue", /"vue"/], ["Angular", /@angular\/core/],
  ["TypeScript", /"typescript"/], ["Node.js", /"express"|"fastify"|"@nestjs\/core"|node:\d/],
  ["Tailwind", /tailwindcss/], ["Vite", /"vite"/],
  ["FastAPI", /fastapi/], ["Flask", /flask/], ["Django", /django/],
  ["PostgreSQL", /psycopg|asyncpg|"pg"|postgres|sqlalchemy/], ["MongoDB", /pymongo|mongoose|mongodb|motor/],
  ["Redis", /redis/], ["MySQL", /mysql/], ["SQLite", /sqlite/],
  ["Docker", /^from |docker/m], ["Kubernetes", /kubernetes|kubectl/],
  ["Azure", /azure/], ["AWS", /boto3|aws-sdk|@aws-sdk/],
  ["Claude / Anthropic", /anthropic/], ["OpenAI", /openai/], ["LangChain", /langchain/], ["LlamaIndex", /llama[-_]index/],
  ["RAG", /faiss|chromadb|pinecone|qdrant|weaviate|pgvector|sentence-transformers/],
  ["MCP", /"@modelcontextprotocol|\bmcp\b/], ["PyTorch", /\btorch\b/], ["Pandas", /pandas/],
];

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
      const c = Math.random() < 0.3 ? 0 : Math.floor(Math.random() * 14);
      days.push({ date: d.toISOString().slice(0, 10), count: c });
    }
    return { days, languages: [["Python", 5e5], ["TypeScript", 3e5], ["JavaScript", 1e5], ["HTML", 6e4], ["Other", 4e4]], restricted: 0 };
  }
  const token = process.env.PROFILE_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN or PROFILE_TOKEN required");
  const blob = (a, e) => `${a}: object(expression:"HEAD:${e}"){ ... on Blob { text } }`;
  const q = `query($login:String!){user(login:$login){
    contributionsCollection{ restrictedContributionsCount
      contributionCalendar{ weeks{ contributionDays{ date contributionCount } } } }
    repositories(first:100, ownerAffiliations:[OWNER,COLLABORATOR,ORGANIZATION_MEMBER], isFork:false, orderBy:{field:PUSHED_AT,direction:DESC}){
      nodes{ isPrivate languages(first:8, orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name } } }
        ${blob("pkg", "package.json")} ${blob("req", "requirements.txt")} ${blob("py", "pyproject.toml")}
        ${blob("dock", "Dockerfile")} ${blob("comp", "docker-compose.yml")} ${blob("be", "backend/requirements.txt")}
        ${blob("fe", "frontend/package.json")} } } } }`;
  const { user } = await gql(q, { login: CONFIG.login }, token);
  const days = user.contributionsCollection.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays).map((d) => ({ date: d.date, count: d.contributionCount }));
  const langs = {}, tech = {};
  for (const r of user.repositories.nodes) {
    for (const e of r.languages.edges) langs[e.node.name] = (langs[e.node.name] || 0) + e.size;
    const text = [r.pkg, r.req, r.py, r.dock, r.comp, r.be, r.fe].map((b) => b?.text || "").join("\n").toLowerCase();
    for (const [label, re] of TECH) if (re.test(text)) tech[label] = (tech[label] || 0) + 1;
  }
  const detected = Object.entries(tech).sort((a, b) => b[1] - a[1]).map((e) => e[0]);
  const sortedLangs = Object.entries(langs).sort((a, b) => b[1] - a[1]);
  if (detected.length) CONFIG.toolkit = [...new Set([...sortedLangs.slice(0, 4).map((l) => l[0]), ...detected])].slice(0, 14);
  return { days, languages: Object.entries(langs).sort((a, b) => b[1] - a[1]), restricted: user.contributionsCollection.restrictedContributionsCount };
}

function level(count, max) {
  if (count <= 0) return 0;
  const r = count / Math.max(max, 1);
  return r > 0.75 ? 4 : r > 0.5 ? 3 : r > 0.25 ? 2 : 1;
}
const frame = (w, h, t, title, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" font-family="${FONT}"><title>${esc(title)}</title>` +
  `<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="10" fill="${t.bg}" stroke="${t.border}"/>${body}</svg>`;

function overview(t, d) {
  const W = 805, cell = 11, gap = 3, step = cell + gap, left = 44, top = 92;
  const first = new Date(d.days[0].date + "T00:00:00Z").getUTCDay();
  const max = Math.max(...d.days.map((x) => x.count));
  const total = d.days.reduce((s, x) => s + x.count, 0);
  const cellSvg = (x, col, row) => `<rect x="${left + col * step}" y="${top + row * step}" width="${cell}" height="${cell}" rx="2" fill="${t.levels[level(x.count, max)]}"><title>${x.date}: ${x.count} contributions</title></rect>`;
  let cells = "", months = "", lastMonth = -1, lastCol = -9;
  d.days.forEach((x, i) => {
    const idx = i + first, col = Math.floor(idx / 7), row = idx % 7;
    const date = new Date(x.date + "T00:00:00Z");
    if (row === 0 && date.getUTCMonth() !== lastMonth) {
      lastMonth = date.getUTCMonth();
      if (col - lastCol < 3 || col > 50) return void (cells += cellSvg(x, col, row));
      lastCol = col;
      months += `<text x="${left + col * step}" y="${top - 8}" font-size="10" fill="${t.muted}">${MONTHS[lastMonth]}</text>`;
    }
    cells += cellSvg(x, col, row);
  });
  const dayLabels = [1, 3, 5].map((r) => `<text x="${left - 8}" y="${top + r * step + 9}" font-size="10" text-anchor="end" fill="${t.muted}">${DAYS[r]}</text>`).join("");

  const byDay = Array(7).fill(0);
  d.days.forEach((x) => (byDay[new Date(x.date + "T00:00:00Z").getUTCDay()] += x.count));
  const maxDay = Math.max(...byDay, 1), by = 240;
  const bars = byDay.map((v, i) => {
    const h = Math.round((v / maxDay) * 56);
    return `<rect x="${left + i * 34}" y="${by + 56 - h}" width="22" height="${h}" rx="3" fill="${t.levels[3]}"/><text x="${left + i * 34 + 11}" y="${by + 70}" font-size="10" text-anchor="middle" fill="${t.muted}">${DAYS[i][0]}${DAYS[i][1]}</text>`;
  }).join("");

  const totalLang = d.languages.reduce((s, l) => s + l[1], 0) || 1;
  const top5 = d.languages.slice(0, 5);
  const shades = [t.levels[4], t.levels[3], t.levels[2], t.levels[1], t.muted];
  let lx = 380, barSvg = "", legend = "";
  const lw = W - 24 - lx;
  top5.forEach(([n, s], i) => {
    const w = Math.max(2, (s / totalLang) * lw);
    barSvg += `<rect x="${lx}" y="${by}" width="${w}" height="10" fill="${shades[i]}"/>`; lx += w;
    legend += `<circle cx="${380 + (i % 3) * 140 + 5}" cy="${by + 32 + Math.floor(i / 3) * 22}" r="5" fill="${shades[i]}"/><text x="${380 + (i % 3) * 140 + 16}" y="${by + 36 + Math.floor(i / 3) * 22}" font-size="12" fill="${t.text}">${esc(n)} <tspan fill="${t.muted}">${Math.round((s / totalLang) * 100)}%</tspan></text>`;
  });
  const ly = top + 7 * step + 4, lxr = W - 24;
  const key = t.levels.map((c, i) => `<rect x="${lxr - 40 - (4 - i) * 14}" y="${ly}" width="11" height="11" rx="2" fill="${c}"/>`).join("");
  const legendSvg = `<text x="${lxr - 40 - 5 * 14 - 2}" y="${ly + 9}" font-size="10" text-anchor="end" fill="${t.muted}">Less</text>${key}<text x="${lxr}" y="${ly + 9}" font-size="10" text-anchor="end" fill="${t.muted}">More</text>`;

  const body =
    `<text x="24" y="38" font-size="20" font-weight="600" fill="${t.text}">${esc(CONFIG.name)}</text>` +
    `<text x="24" y="60" font-size="14" fill="${t.accent}" font-weight="600">${esc(CONFIG.role)}</text>` +
    `<text x="${W - 24}" y="38" font-size="20" font-weight="600" text-anchor="end" fill="${t.text}">${total.toLocaleString("en-US")}</text>` +
    `<text x="${W - 24}" y="58" font-size="12" text-anchor="end" fill="${t.muted}">contributions in the last year · public + private</text>` +
    months + dayLabels + cells +
    legendSvg +
    `<text x="${left}" y="${by - 12}" font-size="12" font-weight="600" fill="${t.text}">Activity by weekday</text>${bars}` +
    `<text x="380" y="${by - 12}" font-size="12" font-weight="600" fill="${t.text}">Most used languages</text>` +
    `<clipPath id="lc"><rect x="380" y="${by}" width="${lw}" height="10" rx="5"/></clipPath><g clip-path="url(#lc)">${barSvg}</g>${legend}`;
  return frame(W, 334, t, `${CONFIG.name}, ${CONFIG.role}: contribution heatmap, weekday activity and languages`, body);
}

function monthsCard(t, d) {
  const W = 400, H = 170;
  const map = new Map();
  d.days.forEach((x) => { const k = x.date.slice(0, 7); map.set(k, (map.get(k) || 0) + x.count); });
  const list = [...map.entries()].slice(-12);
  const max = Math.max(...list.map((e) => e[1]), 1);
  const bars = list.map(([k, v], i) => {
    const h = Math.max(2, Math.round((v / max) * 80)), x = 20 + i * 30.5;
    return `<rect x="${x}" y="${134 - h}" width="22" height="${h}" rx="3" fill="${t.levels[3]}"><title>${k}: ${v}</title></rect><text x="${x + 11}" y="150" font-size="9" text-anchor="middle" fill="${t.muted}">${MONTHS[+k.slice(5) - 1]}</text>`;
  }).join("");
  return frame(W, H, t, "GitHub contributions per month over the past 12 months",
    `<text x="20" y="30" font-size="13" font-weight="600" fill="${t.text}">Contributions per month</text>` + bars);
}

function toolkitCard(t) {
  const W = 400, H = 170;
  let x = 20, y = 56, out = "";
  for (const s of CONFIG.toolkit) {
    const w = s.length * 7 + 20;
    if (x + w > W - 16) { x = 20; y += 34; }
    out += `<rect x="${x}" y="${y}" width="${w}" height="26" rx="13" fill="${t.chip}" stroke="${t.border}"/><text x="${x + w / 2}" y="${y + 17}" font-size="12" text-anchor="middle" fill="${t.text}">${esc(s)}</text>`;
    x += w + 8;
  }
  return frame(W, H, t, `I work with ${CONFIG.toolkit.join(", ")}`,
    `<text x="20" y="30" font-size="13" font-weight="600" fill="${t.text}">Toolkit</text>` + out);
}

function certCard(t) {
  const W = 805, H = 130, c = CONFIG.cert;
  const img = existsSync(c.image)
    ? `<image x="14" y="8" width="198" height="104" href="data:image/png;base64,${readFileSync(c.image).toString("base64")}"/>` : "";
  const words = c.blurb.split(" "); const lines = [""];
  for (const w of words) { if ((lines.at(-1) + " " + w).length > 78) lines.push(w); else lines[lines.length - 1] += (lines.at(-1) ? " " : "") + w; }
  const blurb = lines.map((l, i) => `<text x="230" y="${84 + i * 17}" font-size="12" fill="${t.muted}">${esc(l)}</text>`).join("");
  return frame(W, H, t, `${c.title}, issued by ${c.issuer}`, img +
    `<text x="230" y="34" font-size="11" font-weight="600" letter-spacing="1" fill="${t.accent}">CERTIFICATION</text>` +
    `<text x="230" y="58" font-size="18" font-weight="600" fill="${t.text}">${esc(c.title)}</text>` + blurb +
    `<text x="${W - 24}" y="34" font-size="11" text-anchor="end" fill="${t.muted}">${esc(c.issuer)} \u00b7 Issued ${esc(c.issued)} \u00b7 Valid to ${esc(c.expires)}</text>`);
}

const data = await load();
mkdirSync("cards", { recursive: true });
for (const [mode, t] of Object.entries(THEMES)) {
  writeFileSync(`cards/overview-${mode}.svg`, overview(t, data));
  writeFileSync(`cards/months-${mode}.svg`, monthsCard(t, data));
  writeFileSync(`cards/toolkit-${mode}.svg`, toolkitCard(t));
  writeFileSync(`cards/cert-${mode}.svg`, certCard(t));
}
console.log(`cards written (${data.days.length} days, ${data.languages.length} languages)`);
