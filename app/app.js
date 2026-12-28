// Creator MCP app. Plain JS, no build step, no third-party code.
// All data comes from the local API, which runs the same read-only tools your AI uses.
// Everything shown from data goes through textContent (never innerHTML).

const DOCS = "https://github.com/buildcoolshit/creator-mcp/blob/main/docs/";
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// ---------- icons (static, trusted markup) ----------
const P = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  posts: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  comments: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  pen: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  instagram:
    "M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM17 7h.01",
  youtube: "M3 8.5C3 6 4.5 5 7 5h10c2.5 0 4 1 4 3.5v7c0 2.5-1.5 3.5-4 3.5H7c-2.5 0-4-1-4-3.5zM10 9.5v5l4.5-2.5z",
  github:
    "M9 19c-4 1.5-4-2-6-2.5M15 21v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1-.3-3.4 1.3a11.6 11.6 0 0 0-6.2 0C6.6 2.8 5.6 3.1 5.6 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4.2 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21",
  gcal: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 14h2v2H9z",
  claude: "M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.9 2.9M15.5 15.5l2.9 2.9M5.6 18.4l2.9-2.9M15.5 8.5l2.9-2.9",
  duet: "M8 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM16 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 20c0-3 3-5 6-5s6 2 6 5M10 20c0-3 3-5 6-5s6 2 6 5",
  chat: "M4 5h16v11H8l-4 4z",
  terminal: "M4 5h16v14H4zM7 9l3 3-3 3M12 15h5",
  cursor: "M5 3l14 8-6 2-2 6z",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  ext: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  empty: "M5 7h2M5 12h2M5 17h2M10 7h9M10 12h9M10 17h9",
};
function icon(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("fill", "none");
  s.setAttribute("stroke", "currentColor");
  s.setAttribute("stroke-width", "1.7");
  s.setAttribute("stroke-linecap", "round");
  s.setAttribute("stroke-linejoin", "round");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", P[name] || P.home);
  s.append(p);
  return s;
}

// ---------- tiny DOM helper ----------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") Object.assign(el.style, v);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid === undefined || kid === null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const fmt = new Intl.NumberFormat();
const num = (n) => (n === null || n === undefined ? "–" : fmt.format(Math.round(n)));
const pct = (r) => `${(r * 100).toFixed(1)}%`;
const safeUrl = (u) => (/^https?:\/\//i.test(String(u)) ? String(u) : undefined);
const shortDate = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 1800);
}
async function copy(text, what = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast(what);
  } catch {
    toast("Couldn't copy: select the text and copy it by hand");
  }
}

// ---------- API with a small cache, so moving between pages is instant ----------
const cache = new Map();
async function api(path, body) {
  const key = path + (body ? JSON.stringify(body) : "");
  if (!body || path.includes("draft_caption") === false) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < 60_000) return hit.v;
  }
  const res = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const v = await res.json();
  if (!path.includes("draft_caption")) cache.set(key, { t: Date.now(), v });
  return v;
}
const tool = (name, args = {}) => api(`/api/tools/${name}`, args);

// ---------- state ----------
const state = {
  platform: localStorage.getItem("platform") === "youtube" ? "youtube" : "instagram",
  status: null,
};
function setPlatform(p) {
  state.platform = p;
  localStorage.setItem("platform", p);
  render();
}

// ---------- shared pieces ----------
function header(title, sub, ...right) {
  return h(
    "div",
    { class: "head" },
    h("h1", {}, title),
    sub ? h("span", { class: "sub" }, sub) : null,
    right.length ? h("div", { class: "right" }, ...right) : null,
  );
}
function platformSeg() {
  const b = (p, label) =>
    h("button", { type: "button", "aria-pressed": String(state.platform === p), onclick: () => setPlatform(p) }, label);
  return h(
    "div",
    { class: "seg", role: "group", "aria-label": "Platform" },
    b("instagram", "Instagram"),
    b("youtube", "YouTube"),
  );
}
function sourcePill(result) {
  if (!result) return null;
  return result.source === "mock" || result.mock
    ? h("span", { class: "pill mock", title: "Sample data, not your account" }, "sample data")
    : h("span", { class: "pill green" }, `live · ${result.source}`);
}
function failCard(result) {
  return h(
    "div",
    { class: "card" },
    h("div", { class: "t" }, "Couldn't load this"),
    h("p", { class: "muted" }, result?.error || "Something went wrong."),
    result?.hint ? h("p", { class: "muted small" }, result.hint) : null,
  );
}
function emptyState(title, text) {
  const ic = h("div", { class: "muted" }, icon("empty"));
  ic.firstChild.style.width = "36px";
  ic.firstChild.style.height = "36px";
  return h("div", { class: "empty" }, ic, h("div", { class: "t" }, title), h("div", { class: "muted" }, text));
}
function skeletons(n = 3) {
  return h("div", { class: "grid" }, ...Array.from({ length: n }, () => h("div", { class: "skeleton" })));
}
function codeBlock(text, label) {
  return h(
    "div",
    { class: "codewrap" },
    h("pre", { class: "code" }, text),
    h(
      "button",
      { class: "btn sm", type: "button", onclick: () => copy(text, `${label || "Snippet"} copied`) },
      icon("copy"),
      "Copy",
    ),
  );
}
function heatmap(cells) {
  const max = Math.max(0.0001, ...cells.map((c) => c.avg_engagement));
  const by = new Map(cells.map((c) => [`${c.weekday}-${c.hour}`, c]));
  const grid = h("div", { class: "heat", role: "img", "aria-label": "Engagement by weekday and hour" });
  grid.append(h("span"));
  for (let hr = 0; hr < 24; hr++) grid.append(h("span", { class: "h" }, hr % 3 === 0 ? String(hr) : ""));
  for (const d of WEEKDAYS) {
    grid.append(h("span", {}, d));
    for (let hr = 0; hr < 24; hr++) {
      const c = by.get(`${d}-${hr}`);
      const level = c ? Math.max(1, Math.min(5, Math.ceil((c.avg_engagement / max) * 5))) : 0;
      grid.append(
        h("span", {
          class: `c${level ? ` l${level}` : ""}`,
          title: c
            ? `${d} ${hr}:00 · ${c.posts} post${c.posts > 1 ? "s" : ""} · ${pct(c.avg_engagement)} engagement`
            : `${d} ${hr}:00 · no posts`,
        }),
      );
    }
  }
  const legend = h(
    "div",
    { class: "legend" },
    "Less",
    ...[0, 1, 2, 3, 4, 5].map((l) => h("span", { class: `heat-l c${l ? ` l${l}` : ""}` })),
    "More",
  );
  legend.querySelectorAll(".heat-l").forEach((e) => {
    e.style.width = "14px";
    e.style.height = "10px";
    e.style.borderRadius = "3px";
    e.style.background = `var(--cell-${e.className.match(/l(\d)/)?.[1] ?? 0})`;
  });
  return h("div", {}, grid, legend);
}
const urgencyPill = (d) => {
  const map = {
    overdue: ["red", `${-d.days_left}d overdue`],
    today: ["amber", "today"],
    this_week: ["amber", `in ${d.days_left}d`],
    later: ["", `in ${d.days_left}d`],
  };
  const [cls, label] = map[d.urgency] || ["", ""];
  return h("span", { class: `pill ${cls}` }, label);
};
function deadlineRow(d) {
  const url = safeUrl(d.url);
  return h(
    "div",
    { class: "row" },
    h("span", { class: "muted" }, icon(d.source === "github" ? "github" : "gcal")),
    h(
      "div",
      { class: "main" },
      h("div", { class: "title" }, d.title),
      h("div", { class: "meta" }, `${shortDate(d.due_at)} · ${d.source === "github" ? "GitHub" : "Calendar"}`),
    ),
    urgencyPill(d),
    url
      ? h(
          "a",
          { class: "btn sm", href: url, target: "_blank", rel: "noopener noreferrer", "aria-label": `Open ${d.title}` },
          icon("ext"),
        )
      : null,
  );
}
function sentimentBar(s) {
  const total = s.positive + s.neutral + s.negative || 1;
  const bar = h("div", {
    class: "bar",
    role: "img",
    "aria-label": `${s.positive} positive, ${s.neutral} neutral, ${s.negative} negative`,
  });
  for (const [k, cls] of [
    ["positive", "pos"],
    ["neutral", "neu"],
    ["negative", "neg"],
  ]) {
    const sp = h("span", { class: cls });
    sp.style.width = `${(s[k] / total) * 100}%`;
    bar.append(sp);
  }
  bar.style.height = "8px";
  return h(
    "div",
    {},
    bar,
    h(
      "div",
      { class: "small muted", style: { marginTop: "8px" } },
      `${Math.round((s.positive / total) * 100)}% positive · ${Math.round((s.neutral / total) * 100)}% neutral · ${Math.round((s.negative / total) * 100)}% negative`,
    ),
  );
}

// ---------- pages ----------
async function pageHome(el) {
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  el.append(header("Home", today));
  const stats = h("div", { class: "grid stats" }, skeletons(4));
  el.append(stats);
  const heatCard = h("div", { class: "card" }, h("div", { class: "skeleton" }));
  el.append(
    h("h2", {}, "When your audience engages", h("a", { class: "link", href: "#/best-time" }, "Best time")),
    heatCard,
  );
  const lower = h("div", { class: "grid two" });
  const dlCard = h("div", { class: "card list" }, h("div", { class: "skeleton" }));
  const cmCard = h("div", { class: "card" }, h("div", { class: "skeleton" }));
  lower.append(
    h("div", {}, h("h2", {}, "Coming up", h("a", { class: "link", href: "#/deadlines" }, "Deadlines")), dlCard),
    h(
      "div",
      {},
      h("h2", {}, "Latest post's comments", h("a", { class: "link", href: "#/comments" }, "Comments")),
      cmCard,
    ),
  );
  el.append(lower);

  const p = state.platform;
  const [an, bt, dl, hm, cm] = await Promise.all([
    tool("get_post_analytics", { platform: p, limit: 20 }),
    tool("best_time_to_post", { platform: p, timezone: TZ }),
    tool("track_deadlines", { within_days: 14 }),
    api(`/api/heatmap?platform=${p}&timezone=${encodeURIComponent(TZ)}`),
    tool("summarize_comments", { platform: p }),
  ]);

  stats.replaceChildren();
  const stat = (n, l, href) =>
    h(href ? "a" : "div", { class: "card stat", href }, h("div", { class: "n" }, n), h("div", { class: "l" }, l));
  if (an.ok) {
    const rates = an.data.posts.map((x) => x.engagement_rate).sort((a, b) => a - b);
    const mid = rates.length / 2;
    const median = !rates.length ? 0 : rates.length % 2 ? rates[Math.floor(mid)] : (rates[mid - 1] + rates[mid]) / 2;
    stats.append(
      stat(pct(median), `typical engagement · last ${rates.length} posts`, "#/posts"),
      stat(num(an.data.summary.average_views), "average views", "#/posts"),
    );
  } else stats.append(stat("–", "analytics unavailable", "#/posts"));
  stats.append(
    bt.ok
      ? stat(
          `${bt.data.best_slot.weekday} ${bt.data.best_slot.hour}:00`,
          `best time to post · ${bt.data.confidence} confidence`,
          "#/best-time",
        )
      : stat("–", "best time unavailable"),
  );
  const soon = dl.ok ? dl.data.deadlines.filter((d) => d.urgency !== "later").length : 0;
  stats.append(stat(dl.ok ? String(soon) : "–", "deadlines this week", "#/deadlines"));

  heatCard.replaceChildren(hm.ok ? heatmap(hm.data.cells) : failCard(hm));
  if (hm.ok)
    heatCard.append(
      h(
        "div",
        { class: "small muted", style: { marginTop: "6px" } },
        `Average engagement by the hour you posted · ${hm.data.posts} posts · ${TZ}`,
      ),
    );

  dlCard.replaceChildren();
  if (!dl.ok) dlCard.append(failCard(dl));
  else if (!dl.data.deadlines.length) dlCard.append(emptyState("Nothing due", "No deadlines in the next 14 days."));
  else dl.data.deadlines.slice(0, 4).forEach((d) => dlCard.append(deadlineRow(d)));

  cmCard.replaceChildren();
  if (!cm.ok) cmCard.append(failCard(cm));
  else {
    cmCard.append(sentimentBar(cm.data.sentiment));
    cmCard.append(
      h(
        "div",
        { class: "chips", style: { marginTop: "14px" } },
        ...cm.data.themes.slice(0, 5).map((t) => h("span", { class: "pill" }, `${t.theme} · ${t.count}`)),
      ),
    );
    if (cm.data.reply_angles[0])
      cmCard.append(
        h("p", { class: "callout", style: { marginTop: "14px", marginBottom: "0" } }, cm.data.reply_angles[0]),
      );
  }
}

async function pagePosts(el) {
  el.append(header("Posts", null, platformSeg()));
  const body = h("div", {}, skeletons(3));
  el.append(body);
  const r = await tool("get_post_analytics", { platform: state.platform, limit: 20 });
  body.replaceChildren();
  if (!r.ok) return body.append(failCard(r));
  const s = r.data.summary;
  body.append(
    h(
      "div",
      { class: "grid stats" },
      h(
        "div",
        { class: "card stat" },
        h("div", { class: "n" }, String(s.post_count)),
        h("div", { class: "l" }, "posts analysed"),
      ),
      h(
        "div",
        { class: "card stat" },
        h("div", { class: "n" }, num(s.total_views)),
        h("div", { class: "l" }, "total views"),
      ),
      h(
        "div",
        { class: "card stat" },
        h("div", { class: "n" }, num(s.average_views)),
        h("div", { class: "l" }, "average views"),
      ),
    ),
    h("h2", {}, "What stands out", h("span", { class: "link" }, sourcePill(r))),
    h("p", { class: "callout" }, s.observation),
    h("h2", {}, "Recent posts"),
  );
  const maxEr = Math.max(0.0001, ...r.data.posts.map((x) => x.engagement_rate));
  const list = h("div", { class: "card list" });
  for (const p of r.data.posts) {
    const fill = h("span");
    fill.style.width = `${(p.engagement_rate / maxEr) * 100}%`;
    const tag =
      s.best_post?.id === p.id
        ? h("span", { class: "pill green" }, "best")
        : s.worst_post?.id === p.id
          ? h("span", { class: "pill red" }, "weakest")
          : null;
    const url = safeUrl(p.url);
    list.append(
      h(
        "div",
        { class: "row" },
        h(
          "div",
          { class: "main" },
          h("div", { class: "title" }, p.title),
          h(
            "div",
            { class: "meta" },
            `${shortDate(p.published_at)} · ${num(p.views)} views · ${num(p.likes)} likes · ${num(p.comments)} comments`,
          ),
        ),
        tag,
        h(
          "div",
          { class: "w-120" },
          h(
            "div",
            { class: "small muted", style: { marginBottom: "5px", textAlign: "right" } },
            pct(p.engagement_rate),
          ),
          h("div", { class: "bar" }, fill),
        ),
        url
          ? h(
              "a",
              { class: "btn sm", href: url, target: "_blank", rel: "noopener noreferrer", "aria-label": "Open post" },
              icon("ext"),
            )
          : null,
      ),
    );
  }
  body.append(list);
}

async function pageBestTime(el) {
  el.append(header("Best time", TZ, platformSeg()));
  const body = h("div", {}, skeletons(3));
  el.append(body);
  const [r, hm] = await Promise.all([
    tool("best_time_to_post", { platform: state.platform, timezone: TZ }),
    api(`/api/heatmap?platform=${state.platform}&timezone=${encodeURIComponent(TZ)}`),
  ]);
  body.replaceChildren();
  if (!r.ok) return body.append(failCard(r));
  const d = r.data;
  const next = d.next_occurrence
    ? new Date(d.next_occurrence).toLocaleString(undefined, { weekday: "long", hour: "numeric", minute: "2-digit" })
    : null;
  body.append(
    h(
      "div",
      { class: "card" },
      h("div", { class: "muted small" }, "Post next at"),
      h(
        "div",
        { style: { fontSize: "30px", fontWeight: "600", letterSpacing: "-0.02em", margin: "6px 0" } },
        d.best_slot.label,
      ),
      h(
        "div",
        { class: "chips" },
        h("span", { class: `pill ${d.confidence === "high" ? "green" : "amber"}` }, `${d.confidence} confidence`),
        h("span", { class: "pill" }, `${d.posts_analyzed} posts analysed`),
        next ? h("span", { class: "pill" }, `next: ${next}`) : null,
        sourcePill(r),
      ),
      h("p", { class: "muted", style: { marginBottom: "0" } }, d.best_slot.reasoning),
    ),
    h("h2", {}, "Top slots"),
  );
  const list = h("div", { class: "card list" });
  d.ranked_slots.forEach((s, i) => {
    const fill = h("span");
    fill.style.width = `${s.score}%`;
    list.append(
      h(
        "div",
        { class: "row" },
        h("span", { class: "pill" }, `#${i + 1}`),
        h("div", { class: "main" }, h("div", { class: "title" }, s.label), h("div", { class: "meta" }, s.reasoning)),
        h(
          "div",
          { class: "w-120" },
          h("div", { class: "small muted", style: { marginBottom: "5px", textAlign: "right" } }, `score ${s.score}`),
          h("div", { class: "bar" }, fill),
        ),
      ),
    );
  });
  body.append(
    list,
    h("h2", {}, "Engagement by hour"),
    h("div", { class: "card" }, hm.ok ? heatmap(hm.data.cells) : failCard(hm)),
  );
  if (d.note) body.append(h("p", { class: "small muted" }, d.note));
}

async function pageComments(el) {
  el.append(header("Comments", null, platformSeg()));
  const picker = h("select", { class: "in", id: "post-pick", "aria-label": "Post" });
  const body = h("div", {}, skeletons(2));
  el.append(
    h(
      "div",
      { style: { maxWidth: "460px", marginBottom: "8px" } },
      h("label", { class: "f", for: "post-pick" }, "Post"),
      picker,
    ),
    body,
  );
  const an = await tool("get_post_analytics", { platform: state.platform, limit: 20 });
  if (an.ok)
    an.data.posts.forEach((p) => picker.append(h("option", { value: p.id }, `${p.title} (${num(p.views)} views)`)));
  const load = async () => {
    body.replaceChildren(skeletons(2));
    const r = await tool("summarize_comments", { platform: state.platform, post_id: picker.value || undefined });
    body.replaceChildren();
    if (!r.ok) return body.append(failCard(r));
    const d = r.data;
    body.append(
      h(
        "h2",
        {},
        `Sentiment · ${d.analyzed} of ${d.total_comments} comments`,
        h("span", { class: "link" }, sourcePill(r)),
      ),
      h("div", { class: "card" }, sentimentBar(d.sentiment)),
      h("h2", {}, "Themes"),
      h(
        "div",
        { class: "chips" },
        ...(d.themes.length
          ? d.themes.map((t) => h("span", { class: "pill" }, `${t.theme} · ${t.count}`))
          : [h("span", { class: "muted" }, "No clear themes yet.")]),
      ),
      h("h2", {}, "What people said"),
    );
    const list = h("div", { class: "card list" });
    d.representative_comments.forEach((c) =>
      list.append(
        h(
          "div",
          { class: "row" },
          h(
            "div",
            { class: "main" },
            h("div", {}, c.text),
            h("div", { class: "meta" }, `@${String(c.handle).replace(/^@/, "")}`),
          ),
          h(
            "span",
            { class: `pill ${c.sentiment === "positive" ? "green" : c.sentiment === "negative" ? "red" : ""}` },
            c.sentiment,
          ),
        ),
      ),
    );
    body.append(list, h("h2", {}, "Ways to reply"));
    const angles = h("div", { class: "card list" });
    d.reply_angles.forEach((a) =>
      angles.append(
        h(
          "div",
          { class: "row" },
          h("div", { class: "main" }, a),
          h("button", { class: "btn sm", type: "button", onclick: () => copy(a, "Reply idea copied") }, icon("copy")),
        ),
      ),
    );
    body.append(angles, h("p", { class: "small muted" }, `Method: ${d.method}`));
  };
  picker.addEventListener("change", load);
  await load();
}

async function pageDeadlines(el) {
  let source = "all";
  let within = 14;
  const body = h("div", {}, skeletons(2));
  const seg = h("div", { class: "seg", role: "group", "aria-label": "Source" });
  const days = h(
    "select",
    { class: "in", "aria-label": "Window", style: { width: "auto" } },
    ...[7, 14, 30, 90].map((n) => h("option", { value: n, selected: n === within }, `Next ${n} days`)),
  );
  el.append(header("Deadlines", null, seg, days), body);
  const load = async () => {
    seg.replaceChildren(
      ...[
        ["all", "All"],
        ["calendar", "Calendar"],
        ["github", "GitHub"],
      ].map(([v, l]) =>
        h(
          "button",
          {
            type: "button",
            "aria-pressed": String(source === v),
            onclick: () => {
              source = v;
              load();
            },
          },
          l,
        ),
      ),
    );
    body.replaceChildren(skeletons(2));
    const r = await tool("track_deadlines", { within_days: within, source });
    body.replaceChildren();
    if (!r.ok) return body.append(failCard(r));
    if (!r.data.deadlines.length)
      return body.append(emptyState("No deadlines", `Nothing due in the next ${within} days.`));
    const groups = [
      ["overdue", "Overdue"],
      ["today", "Today"],
      ["this_week", "This week"],
      ["later", "Later"],
    ];
    for (const [k, label] of groups) {
      const items = r.data.deadlines.filter((d) => d.urgency === k);
      if (!items.length) continue;
      body.append(
        h(
          "h2",
          {},
          `${label} · ${items.length}`,
          k === groups.find(([g]) => r.data.deadlines.some((d) => d.urgency === g))[0]
            ? h("span", { class: "link" }, sourcePill(r))
            : null,
        ),
      );
      body.append(h("div", { class: "card list" }, ...items.map(deadlineRow)));
    }
  };
  days.addEventListener("change", () => {
    within = Number(days.value);
    load();
  });
  await load();
}

function pageCaptions(el) {
  el.append(header("Captions", "three ready-to-paste drafts"));
  const err = h("div", { class: "err", id: "topic-err", "aria-live": "polite" });
  const topic = h("input", {
    class: "in",
    id: "topic",
    placeholder: "e.g. editing reels on a phone",
    maxlength: "120",
    "aria-describedby": "topic-err",
  });
  const plat = h(
    "select",
    { class: "in", id: "c-plat" },
    h("option", { value: "instagram" }, "Instagram"),
    h("option", { value: "youtube" }, "YouTube"),
  );
  plat.value = state.platform;
  const tone = h(
    "select",
    { class: "in", id: "c-tone" },
    ...[
      ["hinglish-creator", "Hinglish creator"],
      ["casual", "Casual English"],
      ["professional", "Professional"],
    ].map(([v, l]) => h("option", { value: v }, l)),
  );
  const cta = h(
    "select",
    { class: "in", id: "c-cta" },
    ...["comment", "share", "follow", "save"].map((v) => h("option", { value: v }, v[0].toUpperCase() + v.slice(1))),
  );
  const kw = h("input", { class: "in", id: "c-kw", placeholder: "capcut, transitions (optional)" });
  const go = h("button", { class: "btn primary", type: "submit" }, "Draft captions");
  const out = h("div");
  const form = h(
    "form",
    { class: "card" },
    h(
      "div",
      { class: "form" },
      h("div", { class: "wide" }, h("label", { class: "f", for: "topic" }, "What's the post about?"), topic, err),
      h("div", {}, h("label", { class: "f", for: "c-plat" }, "Platform"), plat),
      h("div", {}, h("label", { class: "f", for: "c-tone" }, "Tone"), tone),
      h("div", {}, h("label", { class: "f", for: "c-cta" }, "Ask viewers to"), cta),
      h("div", { class: "wide" }, h("label", { class: "f", for: "c-kw" }, "Keywords"), kw),
    ),
    h("div", { style: { marginTop: "16px" } }, go),
  );
  topic.addEventListener("input", () => (err.textContent = ""));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (topic.value.trim().length < 2) {
      err.textContent = "Write a few words about the post first.";
      topic.focus();
      return;
    }
    go.textContent = "Drafting…";
    out.replaceChildren(skeletons(3));
    const keywords = kw.value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    const r = await tool("draft_caption", {
      topic: topic.value.trim(),
      platform: plat.value,
      tone: tone.value,
      cta: cta.value,
      keywords: keywords.length ? keywords : undefined,
    });
    go.textContent = "Draft again";
    out.replaceChildren();
    if (!r.ok) return out.append(failCard(r));
    out.append(
      h(
        "h2",
        {},
        "Drafts",
        h(
          "span",
          { class: "link" },
          h("span", { class: "pill" }, r.data.engine === "llm" ? "written by Claude" : "template engine"),
        ),
      ),
    );
    if (r.note && !r.note.startsWith("MOCK DATA")) out.append(h("p", { class: "small muted" }, r.note));
    out.append(
      h(
        "div",
        { class: "grid" },
        ...r.data.variants.map((v) =>
          h(
            "div",
            { class: "card variant" },
            h("span", { class: "pill" }, v.style),
            h("div", { class: "hook" }, v.hook),
            h("p", {}, v.body),
            h("p", {}, v.comment_question),
            h("div", { class: "tags" }, ...v.hashtags.map((t) => h("span", { class: "pill" }, t))),
            h("div", { class: "small muted", style: { marginBottom: "12px" } }, `First comment: ${v.seed_comment}`),
            h(
              "button",
              { class: "btn sm", type: "button", onclick: () => copy(v.full_caption, "Caption copied") },
              icon("copy"),
              "Copy caption",
            ),
          ),
        ),
      ),
    );
  });
  el.append(form, out);
}

const ACCOUNTS = {
  instagram: {
    name: "Instagram",
    icon: "instagram",
    powers: "Posts, best time, comments",
    env: ["INSTAGRAM_ACCESS_TOKEN", "INSTAGRAM_USER_ID"],
    steps: [
      "Use an Instagram Business or Creator account linked to a Facebook Page.",
      "Create an app at developers.facebook.com and add the Instagram Graph API.",
      "Generate a token with instagram_basic and instagram_manage_insights, then exchange it for a long-lived one (about 60 days).",
      "Put the token and your Instagram user ID in your settings file, set CREATOR_MCP_MOCK=0, restart.",
    ],
  },
  youtube: {
    name: "YouTube",
    icon: "youtube",
    powers: "Videos, best time, comments",
    env: ["YOUTUBE_API_KEY", "YOUTUBE_CHANNEL_ID"],
    steps: [
      "In Google Cloud, create a project and enable YouTube Data API v3.",
      "Create an API key (restrict it to that API).",
      "Find your channel ID in YouTube Studio → Settings → Channel → Advanced.",
      "Put both in your settings file, set CREATOR_MCP_MOCK=0, restart.",
    ],
  },
  github: {
    name: "GitHub",
    icon: "github",
    powers: "Issue and milestone due dates",
    env: ["GITHUB_TOKEN", "GITHUB_USERNAME"],
    steps: [
      "Create a fine-grained token at github.com/settings/tokens with read-only Metadata and Issues access (optional, but needed for private repos and assigned issues).",
      "Put it and your username in your settings file, set CREATOR_MCP_MOCK=0, restart.",
    ],
  },
  calendar: {
    name: "Google Calendar",
    icon: "gcal",
    powers: "Deadlines from your calendar",
    env: ["GOOGLE_CALENDAR_ID", "GOOGLE_SERVICE_ACCOUNT_JSON"],
    steps: [
      "In Google Cloud, enable the Calendar API and create a service account with a JSON key.",
      "Share your calendar with the service account's email (See all event details).",
      "Put the calendar ID and the path to the JSON key in your settings file, set CREATOR_MCP_MOCK=0, restart.",
    ],
  },
};
function pageAccount(el, id) {
  const a = ACCOUNTS[id];
  if (!a) return pageHome(el);
  const st = state.status;
  const configured = st?.credentials_configured?.[id];
  const live = st && st.mode === "real" && configured;
  el.append(
    header(
      a.name,
      a.powers,
      h(
        "span",
        { class: `pill ${live ? "green" : configured ? "amber" : ""}` },
        live ? "connected" : configured ? "ready (sample mode on)" : "not connected",
      ),
    ),
    h(
      "div",
      { class: "card" },
      h(
        "div",
        { class: "muted" },
        live
          ? `Creator MCP is reading your real ${a.name} data, read-only.`
          : st?.mode === "mock"
            ? `You're seeing sample data. Connect ${a.name} to see your own numbers.`
            : `${a.name} isn't set up yet, so its tools return a clear error instead of numbers.`,
      ),
      h("h2", {}, "Connect it"),
      h("ol", { class: "steps" }, ...a.steps.map((s) => h("li", {}, s))),
      h("h2", {}, "What goes in your settings file"),
      st?.mac_app
        ? h(
            "p",
            { class: "muted" },
            "In the menu bar choose Creator MCP → Edit Settings (.env)…, fill in these lines, save, then choose Restart Server.",
          )
        : h("p", { class: "muted" }, "Add these lines to the .env file in the creator-mcp folder, then restart."),
      codeBlock(a.env.map((e) => `${e}=`).join("\n") + "\nCREATOR_MCP_MOCK=0", "Settings lines"),
      h(
        "p",
        { class: "small muted" },
        `Keys stay in ${st?.env_file || ".env"} on this computer. The app only ever shows whether they're set, never their values.`,
      ),
      h(
        "a",
        { class: "btn", href: `${DOCS}connectors.md`, target: "_blank", rel: "noopener noreferrer" },
        "Full guide",
        icon("ext"),
      ),
    ),
  );
}

const TRY_FIRST =
  "Use creator-mcp. Call best_time_to_post for Instagram and tell me the best slot, the confidence, and the source it reports. Then call track_deadlines and list what's due this week.";
async function pageAI(el, id) {
  const c = await api("/api/connect");
  const notBuilt = !c.built
    ? h(
        "div",
        { class: "card", style: { marginBottom: "12px" } },
        h("div", { class: "t" }, "Build once first"),
        h("p", { class: "muted" }, "Run this in the creator-mcp folder, then come back:"),
        codeBlock("npm run build", "Command"),
      )
    : null;
  const tryFirst = [
    h("h2", {}, "Then try this"),
    h(
      "div",
      { class: "card" },
      h("p", { class: "muted", style: { marginTop: "0" } }, "Paste into a new chat:"),
      codeBlock(TRY_FIRST, "Prompt"),
    ),
  ];
  const hosted = (app) => [
    h(
      "div",
      { class: "card" },
      h(
        "p",
        { class: "muted", style: { marginTop: "0" } },
        `${app} runs in the cloud, so it reaches Creator MCP through Tailscale Funnel with a secret token in the link.`,
      ),
      h(
        "ol",
        { class: "steps" },
        h("li", {}, "Install Tailscale and sign in."),
        h(
          "li",
          {},
          c.hosted.token_configured ? "Access token: set ✓" : "Add an access token to your settings file:",
          c.hosted.token_configured
            ? null
            : codeBlock(
                `echo "CREATOR_MCP_HTTP_TOKEN=$(openssl rand -hex 24)" >> ${c.mac_app ? JSON.stringify(c.hosted.env_file) : ".env"}`,
                "Command",
              ),
        ),
        h("li", {}, "Start HTTP mode and leave it running:", codeBlock(c.hosted.start, "Command")),
        h("li", {}, "Publish it with Funnel (in a second terminal):", codeBlock(c.hosted.funnel, "Command")),
        h("li", {}, "Your connector link is:", codeBlock(c.hosted.url_template, "Link template")),
      ),
    ),
  ];
  const pages = {
    claude: () => [
      header("Claude", "Desktop and Claude Code"),
      notBuilt,
      h("h2", {}, "Claude Desktop"),
      h(
        "div",
        { class: "card" },
        h(
          "ol",
          { class: "steps" },
          h(
            "li",
            {},
            "Open Claude → Settings → Developer → Edit Config (",
            h("code", {}, c.claude_desktop_config_path),
            ").",
          ),
          h("li", {}, "Paste this in, keeping any servers already there:"),
        ),
        codeBlock(c.claude_desktop, "Config"),
        h(
          "ol",
          { class: "steps", start: "3" },
          h("li", {}, "Quit Claude fully (⌘Q) and reopen it."),
          h("li", {}, "Open the tools menu in a new chat: creator-mcp shows 5 tools."),
        ),
      ),
      h("h2", {}, "Claude Code"),
      h(
        "div",
        { class: "card" },
        codeBlock(c.claude_code, "Command"),
        h("p", { class: "small muted" }, "Check with claude mcp list, or /mcp inside Claude Code."),
      ),
      ...tryFirst,
    ],
    duet: () => [
      header("Claude Duet", "through your Claude account's connectors"),
      ...hosted("Claude Duet"),
      h("h2", {}, "Add it"),
      h(
        "div",
        { class: "card" },
        h(
          "ol",
          { class: "steps" },
          h("li", {}, "On claude.ai: Settings → Connectors → Add custom connector."),
          h("li", {}, "Name it Creator MCP and paste your connector link."),
          h("li", {}, "Start a new Duet conversation and check creator-mcp is listed."),
        ),
      ),
      ...tryFirst,
    ],
    chatgpt: () => [
      header("ChatGPT", "developer mode app"),
      ...hosted("ChatGPT"),
      h("h2", {}, "Add it"),
      h(
        "div",
        { class: "card" },
        h(
          "ol",
          { class: "steps" },
          h("li", {}, "ChatGPT → Settings → Apps → Advanced → turn on Developer mode."),
          h("li", {}, "Create app → name Creator MCP → paste your connector link → authentication None."),
          h("li", {}, "Pick it from the tools menu in a chat."),
        ),
      ),
      ...tryFirst,
    ],
    codex: () => [
      header("Codex", "~/.codex/config.toml"),
      notBuilt,
      h(
        "div",
        { class: "card" },
        h("p", { class: "muted", style: { marginTop: "0" } }, "Add this, then restart Codex and run /mcp:"),
        codeBlock(c.codex, "Config"),
      ),
      ...tryFirst,
    ],
    cursor: () => [
      header("Cursor", "~/.cursor/mcp.json"),
      notBuilt,
      h(
        "div",
        { class: "card" },
        h(
          "p",
          { class: "muted", style: { marginTop: "0" } },
          "Cursor Settings → MCP → Add new MCP server, then paste:",
        ),
        codeBlock(c.cursor, "Config"),
      ),
      ...tryFirst,
    ],
  };
  el.append(...(pages[id] || pages.claude)().filter(Boolean));
}

function pageSettings(el) {
  const st = state.status || {};
  const row = (k, v) => h("div", { class: "row" }, h("div", { class: "main" }, k), h("span", { class: "muted" }, v));
  el.append(
    header("Settings"),
    h(
      "div",
      { class: "card list" },
      row("Data", st.mode === "mock" ? "Sample data (CREATOR_MCP_MOCK=1)" : "Your real accounts"),
      row("Access", "Read-only: nothing is ever posted, edited or deleted"),
      row("Caption engine", st.caption_engine === "llm" ? "Claude (falls back to templates)" : "Templates"),
      row("Time zone", TZ),
      row("Version", st.version || "–"),
    ),
    h("h2", {}, "Accounts"),
    h(
      "div",
      { class: "card list" },
      ...Object.entries(ACCOUNTS).map(([id, a]) =>
        h(
          "a",
          { class: "row", href: `#/account/${id}`, style: { textDecoration: "none" } },
          h("span", { class: "muted" }, icon(a.icon)),
          h("div", { class: "main" }, a.name),
          h("span", { class: `dot ${st.credentials_configured?.[id] ? "on" : ""}` }),
        ),
      ),
    ),
    h("h2", {}, "Help"),
    h(
      "div",
      { class: "chips" },
      h(
        "a",
        { class: "btn", href: `${DOCS}SETUP.md`, target: "_blank", rel: "noopener noreferrer" },
        "Setup guide",
        icon("ext"),
      ),
      h(
        "a",
        { class: "btn", href: `${DOCS}security.md`, target: "_blank", rel: "noopener noreferrer" },
        "Security",
        icon("ext"),
      ),
      h(
        "a",
        { class: "btn", href: `${DOCS}DOT.md`, target: "_blank", rel: "noopener noreferrer" },
        "Run on a dot",
        icon("ext"),
      ),
    ),
  );
}

// ---------- shell ----------
const NAV = [
  ["home", "Home", "home"],
  ["posts", "Posts", "posts"],
  ["best-time", "Best time", "clock"],
  ["comments", "Comments", "comments"],
  ["deadlines", "Deadlines", "calendar"],
  ["captions", "Captions", "pen"],
];
const AIS = [
  ["claude", "Claude", "claude"],
  ["duet", "Claude Duet", "duet"],
  ["chatgpt", "ChatGPT", "chat"],
  ["codex", "Codex", "terminal"],
  ["cursor", "Cursor", "cursor"],
];
function renderSidebar(route) {
  const st = state.status;
  const link = (href, label, ic, active, extra) =>
    h(
      "a",
      { class: `nav${active ? " active" : ""}`, href, "aria-current": active ? "page" : undefined },
      icon(ic),
      label,
      extra,
    );
  const sb = document.getElementById("sidebar");
  const anyLive = st && st.mode === "real" && Object.values(st.credentials_configured || {}).some(Boolean);
  sb.replaceChildren(
    h("div", { class: "brand" }, h("img", { src: "icon.svg", alt: "" }), "Creator"),
    ...NAV.map(([id, label, ic]) => link(`#/${id}`, label, ic, route === id)),
    h("div", { class: "section-label" }, "Accounts"),
    ...Object.entries(ACCOUNTS).map(([id, a]) =>
      link(
        `#/account/${id}`,
        a.name,
        a.icon,
        route === `account/${id}`,
        h("span", {
          class: `dot ${st?.mode === "real" && st.credentials_configured?.[id] ? "on" : ""}`,
          title: st?.credentials_configured?.[id] ? "configured" : "not connected",
        }),
      ),
    ),
    h("div", { class: "section-label" }, "Your AIs"),
    ...AIS.map(([id, label, ic]) => link(`#/ai/${id}`, label, ic, route === `ai/${id}`)),
    h("div", { class: "spacer" }),
    link("#/settings", "Settings", "settings", route === "settings"),
    h(
      "div",
      { class: "foot" },
      h("span", { class: `dot ${anyLive ? "on" : "warn"}` }),
      anyLive ? "Live data" : "Sample data · read-only",
    ),
  );
}
function renderBanner() {
  const b = document.getElementById("banner");
  const st = state.status;
  b.replaceChildren();
  if (!st) return;
  if (st.mode === "mock") {
    b.append(
      h(
        "div",
        { class: "banner" },
        h(
          "div",
          { class: "grow" },
          h("div", { class: "t" }, "You're looking at sample data"),
          h(
            "div",
            { class: "s" },
            "Connect your accounts to see your own numbers. Nothing here is from your account yet.",
          ),
        ),
        h("a", { class: "btn", href: "#/account/instagram" }, "Connect Instagram"),
      ),
    );
  } else {
    const missing = Object.entries(st.credentials_configured || {})
      .filter(([, v]) => !v)
      .map(([k]) => ACCOUNTS[k]?.name);
    if (missing.length)
      b.append(
        h(
          "div",
          { class: "banner" },
          h(
            "div",
            { class: "grow" },
            h("div", { class: "t" }, `${missing.join(", ")} not connected`),
            h("div", { class: "s" }, "Those tools will show a clear error until they're set up."),
          ),
          h("a", { class: "btn", href: "#/settings" }, "See accounts"),
        ),
      );
  }
}
async function render() {
  const route = (location.hash.replace(/^#\/?/, "") || "home").split("?")[0];
  renderSidebar(route);
  renderBanner();
  const page = document.getElementById("page");
  const fresh = h("div", { class: "page", id: "page", tabindex: "-1" });
  page.replaceWith(fresh);
  try {
    if (route === "home") await pageHome(fresh);
    else if (route === "posts") await pagePosts(fresh);
    else if (route === "best-time") await pageBestTime(fresh);
    else if (route === "comments") await pageComments(fresh);
    else if (route === "deadlines") await pageDeadlines(fresh);
    else if (route === "captions") pageCaptions(fresh);
    else if (route.startsWith("account/")) pageAccount(fresh, route.slice(8));
    else if (route.startsWith("ai/")) await pageAI(fresh, route.slice(3));
    else if (route === "settings") pageSettings(fresh);
    else await pageHome(fresh);
  } catch (err) {
    fresh.append(
      failCard({
        error: "The app couldn't reach Creator MCP.",
        hint: "Is npm run app still running? Restart it and reload this page.",
      }),
    );
    console.error(err);
  }
  document.title = `${document.querySelector(".head h1")?.textContent || "Home"} · Creator MCP`;
}

window.addEventListener("hashchange", () => {
  render();
  document.querySelector(".panel").scrollTo({ top: 0 });
});
(async () => {
  try {
    state.status = await api("/api/status");
  } catch {
    state.status = null;
  }
  render();
})();
