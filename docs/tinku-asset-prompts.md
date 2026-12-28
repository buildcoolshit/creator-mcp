# Tinku asset prompts (ChatGPT image + copy)

Ready-to-paste prompts for ChatGPT ("Tinku") to produce the visual assets and a README copy polish. The repo works without any of these: the README uses `assets/architecture.png` until the files below exist.

**Shared palette** (from the architecture diagram):

| Name | Hex | Use |
|---|---|---|
| Ink navy | `#111827` | Text, server block, dark cards |
| Sky | `#0284C7` | MCP server / transport accent |
| Emerald | `#059669` | Tools |
| Amber | `#D97706` | Connectors |
| Pink | `#BE185D` | Output |
| Off-white | `#F8FAFC` | Background |

**General rules for every image:** flat vector, generous whitespace, no photo-realism, no gradients heavier than a subtle tint, no real platform logos (use simple letter badges or abstract glyphs), no fake numbers, follower counts, stars or UI metrics, no text other than what the prompt allows.

---

## 1. Hero banner → `assets/hero.png`

**Size:** 1600×640 (or 1920×768; keep the 2.5:1 ratio).

```text
Create a clean, professional flat-vector hero banner, 1600x640 pixels, for an open-source developer tool called "Creator MCP" (a Model Context Protocol server that connects a content creator's Instagram, YouTube, GitHub and Google Calendar to AI assistants).

Background: solid off-white #F8FAFC.
Composition: five vertical lanes flowing left to right, connected by thin arrows, echoing a software architecture diagram:
 1) a chat bubble (AI client),
 2) a dark ink-navy #111827 rounded server block with a small sky-blue #0284C7 pill,
 3) a stack of five small emerald #059669 rounded cards (tools),
 4) four amber #D97706 rounded cards with abstract circular letter badges (connectors; do NOT use real Instagram/YouTube/GitHub/Google logos),
 5) a few pink #BE185D cards suggesting charts, a calendar and a caption (output).
Style: flat vector, rounded corners, soft shadows at most, lots of whitespace, crisp lines, modern developer-tool aesthetic.
Text: none, OR only the words "Creator MCP" in a bold geometric sans-serif in ink navy at the left. No other words, no numbers, no fake metrics, no UI gibberish text.
No people, no photos, no 3D, no clutter.
```

**README reference:** replace the hero `<img src="assets/architecture.png" …>` at the top of `README.md` with `src="assets/hero.png"` (instructions are in the HTML comment above it). Keep `assets/architecture.png` in the Architecture section.
**Fallback:** until `assets/hero.png` is committed, leave the README pointing at `architecture.png`. GitHub can't run `onerror`, so never reference a file that isn't in the repo.

---

## 2. GitHub social preview / demo thumbnail → `assets/social-preview.png`

**Size:** 1280×640 (GitHub's recommended social preview size). **Safe area:** keep the title and key visuals inside the centre **1080×540**; edges may be cropped in link previews.

```text
Create a 1280x640 flat-vector social preview image for an open-source project called "Creator MCP".

Background: off-white #F8FAFC with a very subtle grid or dot pattern.
Centre-left: big, highly legible title "Creator MCP" in a bold geometric sans-serif, ink navy #111827.
Under it, a smaller subtitle in slate grey: "Your AI's backstage pass to Instagram, YouTube, GitHub & Calendar".
Centre-right: a dark ink-navy #111827 terminal window card with rounded corners and three small window dots, showing 4-5 short abstract lines in sky #0284C7, emerald #059669, amber #D97706 and pink #BE185D (bars or very short code-like tokens, not real readable output, no numbers).
Small accents: four abstract circular letter badges (no real brand logos) connected to the terminal by thin lines.
Keep all text and the terminal inside the central 1080x540 safe area. Text must be spelled exactly as given; no other text, no fake metrics, no stars or user counts.
Clean, high contrast, readable at small thumbnail size.
```

**Set it on GitHub:** repository → **Settings → General → Social preview → Edit → Upload an image** → choose `assets/social-preview.png`.
**Demo reel thumbnail:** the same image works as the launch reel thumbnail; for a 16:9 video thumbnail ask Tinku for a 1280×720 variant with the same layout.
**Fallback:** without it, GitHub shows its default generated card. Nothing in the README depends on this file.

---

## 3. Logo mark → `assets/logo.png`

**Size:** 1024×1024, **transparent background**, must still read at 32×32.

```text
Design a simple, flat logo mark for "Creator MCP", 1024x1024, transparent background.
Concept: a single bold glyph combining a rounded square "hub" in ink navy #111827 with four short connector lines ending in small dots coloured sky #0284C7, emerald #059669, amber #D97706 and pink #BE185D (one hub, four connected sources).
Thick strokes, geometric, no gradients, no text, no letters, no fine detail. It must stay recognisable at 32x32 pixels as a favicon. Centre the mark with comfortable padding.
```

**README reference (optional):** small logo next to the title, e.g. `<img src="assets/logo.png" width="72" alt="Creator MCP logo">` above `<h1>`. Only add after the file exists.
**Fallback:** title text only (current README).

---

## Optional extras

### 4. Background plate for demo recording → `assets/demo-plate.png`

```text
Create a 1920x1080 minimal background plate for screen-recording a terminal demo.
Off-white #F8FAFC to very light slate gradient, a faint dot grid, and a soft ink-navy #111827 rounded rectangle "stage" area centred, about 1500x850, where a terminal window will be placed. Tiny coloured corner accents in sky #0284C7, emerald #059669, amber #D97706, pink #BE185D. No text, no logos, no numbers.
```

Used only in the video edit; not referenced by the README.

### 5. Small icon set → `assets/icons/*.png`

```text
Create a consistent set of 5 flat line icons, each 256x256 on a transparent background, 2.5px-equivalent rounded strokes in ink navy #111827 with one accent colour each:
1) bar chart with an upward arrow (post analytics), accent sky #0284C7
2) clock with a small calendar grid (best time to post), accent emerald #059669
3) speech bubbles with a small heart and a minus sign (comment sentiment), accent amber #D97706
4) flag on a calendar page (deadlines), accent pink #BE185D
5) pencil writing on a card with a hashtag (caption drafts), accent sky #0284C7
Same stroke weight, same padding, no text, no brand logos. Deliver as separate images.
```

Name them `get_post_analytics.png`, `best_time_to_post.png`, `summarize_comments.png`, `track_deadlines.png`, `draft_caption.png` if you want them in the README tool table (optional).

---

## README copy-polish prompt

Paste this into ChatGPT together with the full current `README.md`:

```text
You are polishing the README of an open-source developer tool. Improve clarity and flow of the headline, tagline, the "What is this?" paragraph and the tool table descriptions only.

Hard rules:
- Keep every fact accurate. Do not add features, integrations, numbers, benchmarks, user counts, GitHub stars, testimonials or company names that are not already in the text.
- Do not change any tool name, input field, env var name, command, file path, URL or code block.
- Do not touch the "Demo output" section or anything inside code fences.
- Keep it read-only: never imply the tool posts, edits, schedules or deletes anything.
- Keep "mock data is labelled" and "official APIs only, no scraping" statements intact.
- Tone: confident, concrete, plain English, no hype words ("revolutionary", "game-changing", "supercharge", "10x").
- Keep the tagline under 10 words.

Return: (1) a revised headline + tagline, (2) the revised "What is this?" section, (3) the revised tool table, and (4) a bullet list of every change you made so it can be reviewed.
```

Review every suggestion against the code before merging it.

---

## Asset status

| File | Status |
|---|---|
| `assets/architecture.png` | Present |
| `assets/hero.png` | Pending (prompt 1) |
| `assets/social-preview.png` | Pending (prompt 2) |
| `assets/logo.png` | Pending (prompt 3) |
| `assets/demo-plate.png` | Optional (prompt 4) |
| `assets/icons/*.png` | Optional (prompt 5) |
