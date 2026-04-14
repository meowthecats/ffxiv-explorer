// ============================================================
//  FFXIV Explorer - Backend Server (Zero Dependencies!)
//  Uses ONLY Node.js built-in modules: http, https, path, fs, url
//  No npm install needed.
// ============================================================

const http  = require("http");
const https = require("https");
const path  = require("path");
const fs    = require("fs");
const URL   = require("url");

const PORT   = 3000;
const PUBLIC = path.join(__dirname, "public");

// ── XIVAPI endpoints ──
const V2   = "https://v2.xivapi.com/api";
const V1   = "https://xivapi.com";
const AS   = "https://v2.xivapi.com/api/asset";

// ── 10-min cache ──
const CACHE     = new Map();
const CACHE_TTL = 10 * 60 * 1000;

function fetchJSON(rawUrl) {
  return new Promise((resolve, reject) => {
    const now = Date.now();
    if (CACHE.has(rawUrl)) {
      const h = CACHE.get(rawUrl);
      if (now - h.t < CACHE_TTL) { console.log("[cache]", rawUrl); return resolve(h.d); }
    }
    console.log("[fetch]", rawUrl);
    const u = new URL.URL(rawUrl);
    const lib = u.protocol === "https:" ? https : http;
    const opts = {
      hostname: u.hostname,
      port:     u.port || (u.protocol === "https:" ? 443 : 80),
      path:     u.pathname + u.search,
      method:   "GET",
      headers:  { "User-Agent": "FFXIV-Explorer/3.0", "Accept": "application/json" },
    };
    const req = lib.request(opts, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchJSON(res.headers.location).then(resolve).catch(reject);
      }
      let body = "";
      res.on("data", c => body += c);
      res.on("end", () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          return reject(new Error(`HTTP ${res.statusCode}: ${body.slice(0, 200)}`));
        }
        try {
          const d = JSON.parse(body);
          CACHE.set(rawUrl, { d, t: now });
          resolve(d);
        } catch(e) { reject(new Error("Invalid JSON: " + body.slice(0, 100))); }
      });
    });
    req.on("error", reject);
    req.setTimeout(15000, () => { req.destroy(); reject(new Error("Timeout")); });
    req.end();
  });
}

function fetchHTML(rawUrl) {
  return new Promise((resolve, reject) => {
    console.log("[fetch HTML]", rawUrl);
    const u = new URL.URL(rawUrl);
    const lib = u.protocol === "https:" ? https : http;
    const opts = {
      hostname: u.hostname,
      port:     u.port || (u.protocol === "https:" ? 443 : 80),
      path:     u.pathname + u.search,
      method:   "GET",
      headers:  {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)",
        "Accept": "text/html,application/xhtml+xml,application/xml",
        "Connection": "close"
      },
    };
    const req = lib.get(rawUrl, { headers: opts.headers }, (res) => {
      console.log("[fetch HTML req] Status:", res.statusCode);
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        let loc = res.headers.location;
        if (loc.startsWith("/")) loc = u.origin + loc;
        console.log("[fetch HTML] Redirect to:", loc);
        return fetchHTML(loc).then(resolve).catch(reject);
      }
      let body = "";
      res.on("data", c => body += c);
      res.on("end", () => {
        console.log("[fetch HTML] Finished reading, length:", body.length);
        resolve(body);
      });
    });
    req.on("error", reject);
    req.setTimeout(15000, () => { req.destroy(); reject(new Error("Timeout")); });
    req.end();
  });
}

// ── Helpers ──
function nv(v) {
  if (v == null) return null;
  if (typeof v === "object" && "value" in v) return v.value;
  return v;
}
function iconUrl(f) {
  if (!f) return null;
  if (typeof f === "string") return V1 + f;
  const p = f.path_hr1 || f.path;
  return p ? `${AS}/${p}?format=png` : null;
}
function jsonResp(res, data, status = 200) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
  res.end(body);
}
function errResp(res, msg, status = 500) {
  jsonResp(res, { error: msg }, status);
}
function parseQuery(rawUrl) {
  return Object.fromEntries(new URL.URL("http://x" + rawUrl).searchParams.entries());
}

// ── MIME types for static files ──
const MIME = {
  ".html": "text/html;charset=utf-8",
  ".css":  "text/css",
  ".js":   "application/javascript",
  ".png":  "image/png",
  ".jpg":  "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico":  "image/x-icon",
  ".svg":  "image/svg+xml",
  ".woff2":"font/woff2",
  ".woff": "font/woff",
};

// ── HTTP Server ──
const server = http.createServer(async (req, res) => {
  const parsed   = URL.parse(req.url, true);
  const pathname = parsed.pathname;
  const query    = parsed.query;

  // ── CORS preflight ──
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET" });
    return res.end();
  }

  try {
    // ── API Routes ──

    // GET /api/search?q=...&type=item|action|recipe
    if (pathname === "/api/search") {
      const q = (query.q || "").trim();
      const type = query.type || "item";
      if (!q) return errResp(res, "Provide ?q=...", 400);
      const sheetMap = { item: "Item", action: "Action", recipe: "Recipe" };
      const url = `${V2}/search?sheets=${sheetMap[type]||"Item"}&query=Name~"${encodeURIComponent(q)}"&fields=Name,Icon,LevelItem&limit=24&language=en`;
      const data = await fetchJSON(url);
      const results = (data.results || []).map(r => ({
        id: r.row_id, name: r.fields?.Name || "Unknown",
        icon: iconUrl(r.fields?.Icon), level: nv(r.fields?.LevelItem) || null, type,
      }));
      return jsonResp(res, { results, total: results.length });
    }

    // GET /api/item/:id
    const itemMatch = pathname.match(/^\/api\/item\/(\d+)$/);
    if (itemMatch) {
      const id = itemMatch[1];
      const url = `${V2}/sheet/Item/${id}?fields=Name,Description,Icon,LevelItem,ItemKind.Name,ItemUICategory.Name,ItemSearchCategory.Name,ClassJobCategory.Name,CanBeHq,IsUntradable,PriceMid,PriceLow,StackSize&language=en`;
      const d = await fetchJSON(url);
      const f = d.fields || {};
      return jsonResp(res, {
        id, name: f.Name, description: f.Description, icon: iconUrl(f.Icon),
        level: nv(f.LevelItem), kind: f.ItemKind?.fields?.Name || null,
        uiCat: f.ItemUICategory?.fields?.Name || null,
        category: f.ItemSearchCategory?.fields?.Name || null,
        jobs: f.ClassJobCategory?.fields?.Name || null,
        hq: f.CanBeHq, untrade: f.IsUntradable,
        priceMid: nv(f.PriceMid), priceLow: nv(f.PriceLow), stack: nv(f.StackSize), type: "item",
      });
    }

    // GET /api/action/:id
    const actionMatch = pathname.match(/^\/api\/action\/(\d+)$/);
    if (actionMatch) {
      const id = actionMatch[1];
      const url = `${V2}/sheet/Action/${id}?fields=Name,Icon,Description,ActionCategory.Name,ClassJob.Name,Range,EffectRange,Cast100ms,Recast100ms&language=en`;
      const d = await fetchJSON(url);
      const f = d.fields || {};
      return jsonResp(res, {
        id, name: f.Name, description: f.Description, icon: iconUrl(f.Icon),
        category: f.ActionCategory?.fields?.Name || null,
        job: f.ClassJob?.fields?.Name || null,
        castTime: f.Cast100ms ? (f.Cast100ms / 10).toFixed(1) + "s" : "Instant",
        recastTime: f.Recast100ms ? (f.Recast100ms / 10).toFixed(1) + "s" : null,
        range: nv(f.Range), aoe: nv(f.EffectRange), type: "action",
      });
    }

    // GET /api/character/search?name=...&server=...
    if (pathname === "/api/character/search") {
      const name = (query.name || "").trim();
      const srv  = (query.server || "").trim();
      if (!name) return errResp(res, "Provide ?name=...", 400);
      let dsUrl = `https://na.finalfantasyxiv.com/lodestone/character/?q=${encodeURIComponent(name)}`;
      if (srv) dsUrl += `&worldname=${encodeURIComponent(srv)}`;
      
      const hs = await fetchHTML(dsUrl);
      const results = [];
      const blocks = hs.split('<div class="entry">').slice(1);
      
      for (const b of blocks) {
        const idMatch = b.match(/<a href="\/lodestone\/character\/(\d+)\/"/);
        const avatarMatch = b.match(/<div class="entry__chara__face">\s*<img src="(.*?)"/);
        const nameMatch = b.match(/<p class="entry__name">(.*?)<\/p>/);
        const worldMatch = b.match(/<p class="entry__world"><i[^>]+><\/i>\s*(.*?)<\/p>/);
        
        if (idMatch && nameMatch) {
          results.push({ 
            id: idMatch[1], 
            avatar: avatarMatch ? avatarMatch[1] : null, 
            name: nameMatch[1].replace(/&#39;/g, "'"), 
            server: worldMatch ? worldMatch[1].replace(/&#39;/g, "'") : "Unknown" 
          });
        }
      }
      return jsonResp(res, { results, total: results.length });
    }

    // GET /api/character/:id
    const charMatch = pathname.match(/^\/api\/character\/(\d+)$/);
    if (charMatch) {
      const id = charMatch[1];
      const hs = await fetchHTML(`https://na.finalfantasyxiv.com/lodestone/character/${id}/`);
      
      function get(regex) {
        const mm = hs.match(regex);
        return mm ? mm[1].trim().replace(/&#39;/g, "'") : null;
      }
      
      const name = get(/<p class="frame__chara__name">(.*?)<\/p>/);
      if (!name) return errResp(res, "Character not found", 404);
      
      const title = get(/<p class="frame__chara__title">(.*?)<\/p>/) || null;
      const sdcMatch = hs.match(/<p class="frame__chara__world"><i[^>]*><\/i>(.*?)\s*\[(.*?)\]<\/p>/);
      const server = sdcMatch ? sdcMatch[1] : null;
      const dc = sdcMatch ? sdcMatch[2] : null;

      const portrait = get(/<div class="character__detail__image"><a href="(.*?)"/);
      const avatar = get(/<div class="character__detail__face"><img src="(.*?)"/);
      const bio = get(/<div class="character__selfintroduction">(.*?)<\/div>/s);

      const pbMatch = hs.match(/<p class="character-block__name">(.*?)<br \/>(.*?) \/ (♂|♀)<\/p>/);
      const race = pbMatch ? pbMatch[1].replace(/&#39;/g, "'") : null;
      const tribe = pbMatch ? pbMatch[2].replace(/&#39;/g, "'") : null;
      const gender = pbMatch ? (pbMatch[3] === '♂' ? 'Male' : 'Female') : null;

      const townMatch = hs.match(/<p class="character-block__title">City-state<\/p>\s*<p class="character-block__name">(.*?)<\/p>/);
      const city = townMatch ? townMatch[1] : null;

      const gMatch = hs.match(/<p class="character-block__title">Guardian<\/p>\s*<p class="character-block__name">(.*?)<\/p>/);
      const guardian = gMatch ? gMatch[1] : null;

      const gcMatch = hs.match(/<p class="character-block__title">Grand Company<\/p>\s*<p class="character-block__name">(.*?)\/(.*?)<\/p>/);
      const gcName = gcMatch ? gcMatch[1].trim() : null;
      const gcRank = gcMatch ? gcMatch[2].trim() : null;

      const fcMatch = hs.match(/<div class="character__freecompany__name"><h4><a href="\/lodestone\/freecompany\/.*?\/"(.*?)>(.*?)<\/a><\/h4><\/div>/);
      const fcName = fcMatch ? fcMatch[2].trim() : null;

      const classjobs = [];
      const jobRegex = /<li(?:.*?)class="js__tooltip"data-tooltip="(.*?)">(.*?)<\/li>/g;
      let jm;
      let activeLevel = null;
      let activeJobName = null;
      while ((jm = jobRegex.exec(hs)) !== null) {
        let lv = jm[2];
        if (lv !== '-') {
          const lvi = parseInt(lv, 10);
          const jName = jm[1].split(' / ')[0].trim();
          classjobs.push({ name: jName, level: lvi, exp: 0, expMax: 100 });
          // Very rough active job logic (first class/job parsed is usually not guaranteed to be active, but Lodestone requires parsing HTML active classes. For UI, we'll pick the highest level simply or keep it null).
          if (!activeJobName || lvi >= (activeLevel||0)) { activeLevel = lvi; activeJobName = jName; }
        }
      }

      return jsonResp(res, {
        id, name, title, server, dc, portrait, avatar, bio,
        race, tribe, gender, guardian, city,
        gcName, gcRank, activeJobName, activeLevel,
        classjobs,
        minionCount: null, mountCount: null, achieveCount: null, achievePoints: null,
        freeCompany: fcName ? { name: fcName, tag: "", server: server, activeMemberCount: "?" } : null,
      });
    }

    // ── Static file serving ──
    let filePath = pathname === "/" ? "/index.html" : pathname;
    filePath = path.join(PUBLIC, filePath.replace(/\.\./g, "")); // prevent traversal
    if (!filePath.startsWith(PUBLIC)) { res.writeHead(403); return res.end("Forbidden"); }

    const ext  = path.extname(filePath).toLowerCase();
    const mime = MIME[ext] || "application/octet-stream";

    fs.readFile(filePath, (err, data) => {
      if (err) {
        // fallback to index.html for SPA
        fs.readFile(path.join(PUBLIC, "index.html"), (e2, idx) => {
          if (e2) { res.writeHead(404); return res.end("Not found"); }
          res.writeHead(200, { "Content-Type": "text/html;charset=utf-8" });
          res.end(idx);
        });
      } else {
        res.writeHead(200, { "Content-Type": mime });
        res.end(data);
      }
    });

  } catch (err) {
    console.error("[error]", pathname, err.message);
    errResp(res, err.message);
  }
});

server.listen(PORT, () => {
  console.log("");
  console.log("  🗡️  FFXIV Explorer");
  console.log("  ──────────────────────────────────────");
  console.log(`  🌐  Open: http://localhost:${PORT}`);
  console.log("  📡  Characters via XIVAPI v1/Lodestone");
  console.log("  ⚔️   Items/Abilities via XIVAPI v2");
  console.log("  ──────────────────────────────────────");
  console.log("  Press Ctrl+C to stop");
  console.log("");
});
