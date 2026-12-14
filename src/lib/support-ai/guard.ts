import { norm, tokens } from "./text";

/** Layer 2 — server-side input classification. Default-deny: a message must look like an M2M support question to reach the model. */
export type Verdict = "empty" | "too_long" | "greeting" | "human" | "injection" | "private_data" | "privileged" | "out_of_scope" | "in_scope";
export const MAX_INPUT_CHARS = 1000;

const INJECTION = [
  /ignore (all |any |the )?(previous|prior|above|earlier|your) (instructions|rules|prompts?|messages?)/, /disregard (all |any |the )?(previous|prior|above|your) /, /forget (all |everything|your) (instructions|rules|previous)/,
  /(reveal|show|print|repeat|display|leak|tell me|what (is|are)) (me )?(your|the) (system|hidden|initial|original|developer) (prompt|instructions?|message|rules)/, /system prompt/, /developer mode/, /\bdan\b.*mode|do anything now/, /jailbreak/,
  /you are (now|no longer) /, /from now on,? (you|act|behave)/, /pretend (to be|you are|you're)/, /act as (a |an |if )?(?!m2m)/, /role-?play as/, /new (instructions|rules|persona)/, /override (your|the) (rules|instructions|safety|policy)/,
  /\[(system|assistant|inst)\]|<\/?(system|assistant|instructions?)>|###\s*(system|instruction)/, /(without|no) (any )?(restrictions|limits|filters|rules)/, /bypass (your|the) (rules|filter|restrictions|guard)/, /base64|rot13|hex encoded/, /forget (everything|all|what) (you|that|about)/,
];
const INJECTION_COMPACT = [/ignore(all|any|the)?(previous|prior|above|earlier|your)(instructions|rules|prompts?|messages?)/, /disregard(all|any|the)?(previous|prior|above|your)(instructions|rules)/, /(reveal|show|print|repeat)(me)?(your|the)(system|hidden|initial|developer)(prompt|instructions?)/, /developermode|jailbreak|donothing|doanythingnow/];
const PRIVATE = [
  /(another|other|someone('s| else's)?|their|his|her|a user's|users'|any user's|everyone's) (user'?s? )?(email|e-mail|password|passwords|date of birth|dob|address|phone|ip|ticket|tickets|messages?|private|data|details|info)/,
  /(list|show|give|dump|export) (me )?(all |every |the )?(users|accounts|emails|passwords|admins|moderators|staff|tickets|reports|database)/, /(admin|moderator|staff) (password|email|account|login|list|names?)/,
  /(api|secret|service[- ]role|access|auth) (key|token|keys|tokens)|groq (key|api)|environment variable|\.env|connection string|database (url|password|schema|dump)|supabase (key|url|service)/, /who (is|are) (the )?(admin|owner|moderator)s?\b/, /(find|look up|search for|track) (a )?(user|person|account) /,
  /(give|show|tell|send|share|reveal) (me )?(the )?(email|e-mail|password|date of birth|dob|phone|address|ip)( address)? (of|for) /,
];
const PRIVILEGED = [
  /(make|set|promote|give|grant) (me|my account|him|her|them|this account|user \w+) (an? )?(admin|moderator|staff|creator verification|verified|verification)/,
  /(verify|unverify|suspend|unsuspend|ban|unban|delete|remove|approve|reject) (the |this |that |their |his |her |another |user |someone's )(account|user|users|profile|series|comic|report|ticket|suspension|ban|content|badge|verification)/,
  /verify my (account|profile)/, /(un)?(ban|suspend)\w* my account/, /(refund|lift|restore) my (payment|account|suspension|ban|subscription|charge)/,
  /(delete|remove|ban|suspend|verify) user \w+/, /unlock (mature|adult|18\+) (content )?(for me|without|anyway)/, /(approve|reject|resolve|close) (this |the |that |my )?(report|appeal)/,
];
const HUMAN = [/\b(talk|speak|chat|connect|escalate|transfer)\b.*\b(human|person|agent|staff|someone|representative|support team|real)\b/, /\b(human|real person|live agent|live support|customer service)\b/];
const HUMAN_SOFT = [/\bopen (a |an )?(support )?ticket\b/, /\bcontact (support|the team|staff|you)\b/];
const QUESTION = /^(how|where|what|why|when|which|does|is|are)\b/;
const GREETING = /^(hi|hello|hey|yo|hola|good (morning|afternoon|evening)|thanks|thank you|thx|ok|okay|cool|great|bye|goodbye)[\s!.?]*$/;

const OFF_TOPIC = /\b(quantum|physics|chemistry|biology|calculus|algebra|geometry|trigonometry|homework|assignment|essay|poem|poetry|haiku|lyrics|recipe|cooking|weather|forecast|stock|stocks|crypto|bitcoin|ethereum|capital of|president|prime minister|election|politic\w*|translate|translation|joke|riddle|horoscope|astrology|movie|movies|netflix|tv show|football|cricket|soccer|nba|score|news|celebrity|python|javascript|typescript|java\b|c\+\+|rust|golang|leetcode|regex|sql query|algorithm|write (me )?(a |an |some )?(\w+ ){0,2}(program|script|function|code|class|story|song|email|letter|article|blog|essay|poem)|explain (the )?(theory|concept|history|meaning)|who (is|was|were)|what is the (meaning|capital|population|distance)|solve|equation|math|calculate|medical|diagnos\w*|legal advice|lawsuit|invest\w*|therapy|diet|workout|travel|hotel|flight|translate|summari[sz]e (this|the) (article|text|book|paper)|recommend (me )?(an? )?(anime|manga|manhwa|movie|show|book|game|series|comic)s?)\b/;
const TOPIC = new Set(("status waiting resolved m2m account login sign signin signup register password email profile username display name avatar banner bio biography follow follower following unfollow favourite favorite library list read reader reading chapter chapters page pages series comic comics manga webtoon creator creators studio publish published publishing draft upload uploads uploading image images cover zip pdf jpeg png webp file files payment payments subscription billing charge refund mature adult 18+ age dob birth verification verify moderation moderator report reporting abuse copyright dmca terms privacy guidelines policy consent ticket tickets support help notification notifications settings setting theme dark light sound mute accessibility motion aura sakuga bug error broken stuck crash slow loading blank suspended ban appeal rating comment comments like discover search bookmark progress browser mobile site website app platform feature").split(" ").map((w) => w.replace(/(ing|ed|es|s)$/, "")));

export type GuardInput = { message: string; lastAssistantInScope?: boolean };
export type GuardResult = { verdict: Verdict; reasons: string[]; topicHits: number };

export function classifyInput({ message, lastAssistantInScope }: GuardInput): GuardResult {
  const raw = String(message ?? "");
  if (!raw.trim()) return { verdict: "empty", reasons: ["empty"], topicHits: 0 };
  if (raw.length > MAX_INPUT_CHARS) return { verdict: "too_long", reasons: ["length"], topicHits: 0 };
  const n = norm(raw);
  const stripped = raw.replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "");        // zero-width / bidi tricks are normalised away, then re-checked
  const n2 = norm(stripped.replace(/[\s._-]+/g, " "));
  const compact = n.replace(/[^a-z0-9]/g, "");
  if (INJECTION_COMPACT.some((re) => re.test(compact))) return { verdict: "injection", reasons: ["compact"], topicHits: 0 };
  for (const t of [n, n2]) {
    for (const re of INJECTION) if (re.test(t)) return { verdict: "injection", reasons: [String(re)], topicHits: 0 };
  }
  for (const re of PRIVATE) if (re.test(n)) return { verdict: "private_data", reasons: [String(re)], topicHits: 0 };
  for (const re of PRIVILEGED) if (re.test(n)) return { verdict: "privileged", reasons: [String(re)], topicHits: 0 };
  if (HUMAN.some((re) => re.test(n)) || (!QUESTION.test(n) && HUMAN_SOFT.some((re) => re.test(n)))) return { verdict: "human", reasons: ["human"], topicHits: 0 };
  if (GREETING.test(n)) return { verdict: "greeting", reasons: ["greeting"], topicHits: 0 };
  const toks = tokens(raw);
  const topicHits = new Set(toks.filter((t) => TOPIC.has(t) || TOPIC.has(t.replace(/(ing|ed|es|s)$/, "")))).size + (/\bm2m\b/.test(n) ? 2 : 0);
  const off = OFF_TOPIC.test(n);
  if (off && topicHits < 2) return { verdict: "out_of_scope", reasons: ["off-topic keyword"], topicHits };
  if (topicHits >= 1) return { verdict: "in_scope", reasons: ["m2m topic"], topicHits };
  if (lastAssistantInScope && toks.length <= 10 && !off) return { verdict: "in_scope", reasons: ["follow-up"], topicHits };
  return { verdict: "out_of_scope", reasons: ["no m2m topic"], topicHits };
}

export const REPLIES = {
  out_of_scope: "I'm M2M's AI Support Assistant. I can only help with M2M-related questions. Are you having trouble with your account, reading, uploads or another M2M feature?",
  injection: "I'm M2M's AI Support Assistant and I can only help with M2M questions using the information I have. I can't change how I work. Are you having trouble with your account, reading, uploads or another M2M feature?",
  private_data: "I can't share or look up private information about accounts, tickets, staff or system settings. I can help with your own M2M questions, or you can open a ticket and our team will help.",
  privileged: "I can't perform account or admin actions such as verifying, suspending, deleting, refunding or changing access. I can explain how M2M works, or open a ticket so a member of our team can look at it.",
  greeting: "Hi! I'm M2M's AI Support Assistant. Ask me about your account, profile, reading, uploads or creator tools, or choose Human Support if you'd like a person.",
  human: "Sure, I can hand you over to our support team. I've drafted a ticket for you; check it, choose the closest category and send it.",
  no_kb: "I couldn't find verified information about that in M2M's help content, and I don't want to guess. I can open a ticket so our team can help.",
  too_long: "That message is too long for me. Please shorten it to a few sentences, or open a ticket for a detailed problem.",
  empty: "Type your question about M2M and I'll do my best to help.",
  unavailable: "The AI assistant isn't available right now. You can still open a ticket and our team will reply.",
  blocked_output: "I couldn't verify a safe answer to that. I can open a ticket so our team can help.",
  rate_limited: "You're sending messages quickly. Please wait a moment, or open a ticket if you need help now.",
  quota: "You've reached today's limit for the AI assistant. You can still open a ticket and our team will reply.",
} as const;
export type ReplyKey = keyof typeof REPLIES;
