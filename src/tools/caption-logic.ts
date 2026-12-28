/**
 * Deterministic caption drafting. Same input -> same output, no LLM, no network.
 * Template variants are picked with an FNV-1a hash of topic + platform + tone (+ style).
 */
import type { CaptionDraftData, CaptionVariant, Cta, Platform } from "../types.js";

export interface DraftCaptionInput {
  topic: string;
  platform: Platform;
  tone?: string;
  cta?: Cta;
  keywords?: string[];
}

/** 32-bit FNV-1a hash. */
export function fnv1a(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function pick<T>(arr: readonly T[], seed: string): T {
  return arr[fnv1a(seed) % arr.length]!;
}

type Lang = "hinglish" | "english";
type Style = "curiosity" | "bold-claim" | "story";
const STYLES: Style[] = ["curiosity", "bold-claim", "story"];

export function isHinglishTone(tone: string): boolean {
  return /hinglish|hindi|desi/i.test(tone);
}

// Hooks never mention the topic: they sell the viewer benefit or poke their ego.
const HOOKS: Record<Lang, Record<Style, string[]>> = {
  hinglish: {
    curiosity: [
      "Ye galti zyaadatar creators karte hain… kya tum bhi? 👀",
      "Sirf ek chhota sa change, aur result poora badal gaya 👀",
      "Ye pehle pata hota toh 6 mahine bach jaate…",
    ],
    "bold-claim": [
      "Agar tum ye already karte ho, toh tum top 1% mein ho 🔥",
      "Smart log ye chupchaap kar rahe hain. Baaki abhi bhi soch rahe hain.",
      "Iske baad tum pehle jaisa kaam nahi kar paoge. Guarantee.",
    ],
    story: [
      "Pichle hafte tak mera bhi yahi haal tha… phir ye hua 👇",
      "Sach bataun? Pehli baar try kiya toh sab ulta pad gaya 😅",
      "Ye wahi cheez hai jo kaash kisi ne mujhe pehle bata di hoti.",
    ],
  },
  english: {
    curiosity: [
      "Most people get this wrong, and never notice. 👀",
      "One small change. Completely different results.",
      "I wish someone had shown me this 6 months ago…",
    ],
    "bold-claim": [
      "If you already do this, you're ahead of 99% of people. 🔥",
      "The smartest people you follow quietly do this.",
      "Once you see this, you can't go back to the old way.",
    ],
    story: [
      "Last week I was stuck in the exact same spot… then this happened 👇",
      "Honest moment: my first attempt was a total mess 😅",
      "This is the thing I wish someone had told me on day one.",
    ],
  },
};

const BODIES: Record<Lang, Record<Style, ((t: string) => string)[]>> = {
  hinglish: {
    curiosity: [
      (t) => `${t} mein ek step hai jo almost sab skip kar dete hain. End tak dekho, last point game changer hai.`,
      (t) =>
        `${t} ko lekar sab complicated sochte hain. Asli farak sirf ek cheez se padta hai, video mein dikhaya hai.`,
      (t) => `${t} ka ye simple sa tareeka bahut kam log use karte hain. 30 second do, farak khud dikhega.`,
    ],
    "bold-claim": [
      (t) => `${t} pe maine jo seekha, sab seedha yahan hai. No fluff, sirf wo jo actually kaam karta hai.`,
      (t) => `${t} ka ye approach try karo, aur dekho kitna time bachta hai. Baaki sab optional hai.`,
      (t) => `${t} mein beginners aur pros ka farak yahi hai. Ab tumhe bhi pata hai.`,
    ],
    story: [
      (t) =>
        `${t} pe hafton tak kuch kaam nahi kiya. Phir ek chhoti si cheez badli aur sab click ho gaya. Poori journey video mein hai.`,
      (t) =>
        `${t} ke saath mera pehla experience disaster tha. Yahan wo sab hai jo maine galat kiya, taaki tum na karo.`,
      (t) => `${t} ki wajah se mera poora workflow badal gaya. Kaise, wo is video mein.`,
    ],
  },
  english: {
    curiosity: [
      (t) =>
        `There's one step in ${t} that almost everyone skips. Watch till the end, the last point changes everything.`,
      (t) => `Everyone overcomplicates ${t}. The real difference comes down to one thing, and it's in this video.`,
      (t) => `A simple ${t} approach very few people use. Give it 30 seconds and see the difference yourself.`,
    ],
    "bold-claim": [
      (t) => `Everything I learned about ${t}, straight to the point. No fluff, only what actually works.`,
      (t) => `Try this ${t} approach and count the hours you save. Everything else is optional.`,
      (t) => `This is the gap between beginners and pros in ${t}. Now you know it too.`,
    ],
    story: [
      (t) =>
        `I was stuck on ${t} for weeks. Then one small change made everything click. The full journey is in this video.`,
      (t) => `My first try at ${t} was a disaster. Here's everything I got wrong, so you don't have to.`,
      (t) => `${capitalize(t)} completely changed my workflow. Here's how.`,
    ],
  },
};

const QUESTIONS: Record<Lang, Record<Cta, string[]>> = {
  hinglish: {
    comment: [
      "Tumhara sabse bada struggle kya hai isme? Comment mein batao 👇",
      "Tum kaunsa step pehle try karoge? Comment karo 👇",
      "Isme tumhari sabse badi galti kya thi? Neeche likho 👇",
    ],
    share: [
      "Kisko ye sabse zyada chahiye? Usse abhi share karo 📤",
      "Kis dost ko ye abhi sunna chahiye? Unhe bhejo 📤",
      "Tumhari team mein kisko ye dekhna chahiye? Share kar do 📤",
    ],
    follow: [
      "Aisa aur kya seekhna hai? Batao, aur follow karo taaki miss na ho ✅",
      "Next kya cover karun? Comment karo aur follow kar lo ✅",
      "Part 2 chahiye? Follow karo, jaldi aa raha hai ✅",
    ],
    save: [
      "Kaunsa point tum pehle try karoge? Save kar lo, baad mein kaam aayega 📌",
      "Ye list kab use karoge? Abhi save kar lo 📌",
      "Baad mein dhoondhna na pade, isliye save kar lo. Kaunsa tip best laga? 📌",
    ],
  },
  english: {
    comment: [
      "What's your biggest struggle with this? Tell me below 👇",
      "Which step are you trying first? Drop it in the comments 👇",
      "What's the biggest mistake you made here? Comment below 👇",
    ],
    share: [
      "Who needs to see this most? Send it to them 📤",
      "Which friend is still making this mistake? Share it with them 📤",
      "Who on your team should see this? Pass it on 📤",
    ],
    follow: [
      "What should I break down next? Tell me, and follow so you don't miss it ✅",
      "Want part 2? Follow, it's coming soon ✅",
      "What should I cover next? Comment and follow for more ✅",
    ],
    save: [
      "Which tip will you try first? Save this for later 📌",
      "When will you use this? Save it now so you can find it 📌",
      "Save this so you don't have to hunt for it later. Which tip was best? 📌",
    ],
  },
};

const SEEDS: Record<Lang, Record<Style, string[]>> = {
  hinglish: {
    curiosity: [
      "Part 2 chahiye toh '2' likho 👇",
      "Kisi ne last point notice kiya? 👀",
      "Jo end tak dekh raha hai, ek 🔥 drop karo",
    ],
    "bold-claim": ["Agree ya disagree? Honest raho 👇", "Kaun kaun ye already karta hai? 🙋", "Change my mind 👇"],
    story: [
      "Tumhare saath bhi aisa hua hai? Batao 👇",
      "Apni story comment mein share karo, har ek padhi jaayegi 🙏",
      "Sirf mere saath hi aisa nahi hua na? 😅",
    ],
  },
  english: {
    curiosity: [
      "Comment '2' if you want part 2 👇",
      "Did anyone catch the last point? 👀",
      "Drop a 🔥 if you watched till the end",
    ],
    "bold-claim": ["Agree or disagree? Be honest 👇", "Who's already doing this? 🙋", "Change my mind 👇"],
    story: [
      "Has this happened to you too? 👇",
      "Share your story below, I read every one 🙏",
      "Tell me I'm not the only one 😅",
    ],
  },
};

const BANNED_TAGS = new Set([
  "follow4follow",
  "f4f",
  "like4like",
  "l4l",
  "followforfollow",
  "likeforlike",
  "followback",
  "followme",
  "likeforlikes",
  "likes4likes",
  "tagsforlikes",
  "instalike",
  "sub4sub",
  "subforsub",
  "comment4comment",
  "spam4spam",
  "pleasefollow",
  "followers",
  "likes",
  "viral",
  "explorepage",
  "fyp",
  "foryou",
  "foryoupage",
]);

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "of",
  "to",
  "for",
  "in",
  "on",
  "with",
  "my",
  "your",
  "how",
  "what",
  "why",
  "is",
  "are",
  "be",
  "at",
  "by",
  "from",
  "this",
  "that",
  "it",
  "i",
  "you",
  "we",
  "vs",
  "ka",
  "ki",
  "ke",
  "mein",
  "aur",
  "se",
  "ko",
  "hai",
  "kaise",
  "kya",
  "ye",
  "do",
  "into",
  "about",
  "using",
  "me",
  "us",
  "so",
  "up",
  "as",
  "if",
  "our",
  "its",
  "pe",
  "par",
  "toh",
  "bhi",
  "new",
  "make",
  "get",
  // generic verbs / time words that make weak or spammy tags ("#save", "#week")
  "save",
  "saves",
  "saved",
  "makes",
  "gets",
  "use",
  "uses",
  "try",
  "every",
  "week",
  "weeks",
  "hour",
  "hours",
  "day",
  "days",
  "minute",
  "minutes",
  "min",
  "mins",
  "time",
  "times",
  "way",
  "ways",
  "thing",
  "things",
  "one",
]);

const PLATFORM_TAGS: Record<Platform, string[]> = {
  instagram: ["#reels", "#creatortips", "#contentcreator", "#reelitfeelit", "#instagramtips"],
  youtube: ["#shorts", "#youtubecreator", "#creatortips", "#contentcreator", "#youtubetips"],
};

function slugTag(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .slice(0, 30);
}

/** 5-8 lowercase, deduped, non-spammy hashtags from topic words, keywords and platform tags. */
export function buildHashtags(topic: string, platform: Platform, keywords: string[] = [], hinglish = false): string[] {
  const words = (topic.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 2 && !STOPWORDS.has(w));
  const candidates: string[] = [];
  // One compound tag from the first two meaningful words (e.g. "ai tools" -> #aitools), then single words.
  const significant = words.slice(0, 2);
  if (significant.length === 2) candidates.push(significant.join(""));
  candidates.push(...words);
  candidates.push(...keywords.map(slugTag));
  const out: string[] = [];
  const add = (raw: string) => {
    const t = slugTag(raw.replace(/^#/, ""));
    if (t.length < 2 || /^\d+$/.test(t) || BANNED_TAGS.has(t)) return;
    const tag = `#${t}`;
    if (!out.includes(tag)) out.push(tag);
  };
  // Up to 5 topic/keyword tags, then platform tags fill to 8 (min 5 guaranteed by platform list).
  for (const c of candidates) {
    if (out.length >= 5) break;
    add(c);
  }
  const platformTags = [...PLATFORM_TAGS[platform]];
  if (hinglish) platformTags.splice(2, 0, "#indiancreators");
  for (const p of platformTags) {
    if (out.length >= 8) break;
    add(p);
  }
  return out.slice(0, 8);
}

/**
 * Clean hashtags from any source (e.g. an LLM): lowercase, strip junk, drop banned/spam tags, dedupe,
 * then top up from `fallback` so the result always has 5-8 tags.
 */
export function normalizeHashtags(raw: string[], fallback: string[]): string[] {
  const out: string[] = [];
  const add = (r: string) => {
    const t = slugTag(r.replace(/^#+/, ""));
    if (t.length < 2 || /^\d+$/.test(t) || BANNED_TAGS.has(t)) return;
    const tag = `#${t}`;
    if (!out.includes(tag) && out.length < 8) out.push(tag);
  };
  raw.forEach(add);
  for (const f of fallback) {
    if (out.length >= 5) break;
    add(f);
  }
  return out;
}

/** Ready-to-paste caption. YouTube descriptions carry at most 3 hashtags. */
export function assembleFullCaption(
  hook: string,
  body: string,
  question: string,
  hashtags: string[],
  platform: Platform,
): string {
  const tags = platform === "youtube" ? hashtags.slice(0, 3) : hashtags;
  return [hook, "", body, "", question, "", tags.join(" ")].join("\n");
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function stripEmoji(s: string): string {
  const out = s
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return /[.!?…:]$/.test(out) ? out : `${out}.`;
}

/** Lowercase the first letter for mid-sentence use, unless the first word looks like an acronym/brand ("MCP", "iPhone"). */
function midSentence(topic: string): string {
  const first = topic.split(" ")[0] ?? "";
  if (first.length > 1 && (first === first.toUpperCase() || /[A-Z]/.test(first.slice(1)))) return topic;
  return topic.charAt(0).toLowerCase() + topic.slice(1);
}

function cleanTopic(topic: string): string {
  return topic.replace(/\s+/g, " ").trim();
}

export function draftCaptions(input: DraftCaptionInput): CaptionDraftData {
  const topic = cleanTopic(input.topic);
  const tone = input.tone?.trim() || "hinglish-creator";
  const cta: Cta = input.cta ?? "comment";
  const platform = input.platform;
  const keywords = (input.keywords ?? [])
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 8);
  const lang: Lang = isHinglishTone(tone) ? "hinglish" : "english";
  const professional = /professional|formal|corporate|linkedin/i.test(tone);
  const baseSeed = `${topic.toLowerCase()}|${platform}|${tone.toLowerCase()}`;
  const hashtags = buildHashtags(topic, platform, keywords, lang === "hinglish");

  const variants: CaptionVariant[] = STYLES.map((style) => {
    const seed = `${baseSeed}|${style}`;
    let hook = pick(HOOKS[lang][style], `${seed}|hook`);
    let body = capitalize(pick(BODIES[lang][style], `${seed}|body`)(midSentence(topic)));
    if (keywords.length > 0) {
      const list = keywords.slice(0, 3).join(", ");
      body += lang === "hinglish" ? ` Isme cover kiya: ${list}.` : ` Covered: ${list}.`;
    }
    // Offset by style index so the 3 variants never share the same closing question.
    const qPool = QUESTIONS[lang][cta];
    let question = qPool[(fnv1a(`${baseSeed}|q`) + STYLES.indexOf(style)) % qPool.length]!;
    let seedComment = pick(SEEDS[lang][style], `${seed}|seed`);
    if (professional) {
      hook = stripEmoji(hook);
      body = stripEmoji(body);
      question = stripEmoji(question);
      seedComment = stripEmoji(seedComment);
    }
    const full_caption = assembleFullCaption(hook, body, question, hashtags, platform);
    return {
      style,
      hook,
      body,
      comment_question: question,
      hashtags: [...hashtags],
      seed_comment: seedComment,
      full_caption,
    };
  });

  return { topic, platform, tone, cta, engine: "template", variants };
}
