import { isUserBanned } from "@/lib/auth/is-user-banned";
import { sanitizeChatHistory } from "@/lib/chat/assistant";
import {
  loadResidentSnapshot, loadStaffSnapshot, residentAnnouncementsAnswer, residentContextText,
  residentReportListAnswer, staffContextText, staffOfflineAnswer, type ResidentSnapshot,
} from "@/lib/chat/context";
import { answerFromFaq, detectLang, type FaqLang } from "@/lib/chat/faq";
import { createRateLimiter, geminiApiKey, geminiTextStream, startGemini, textResponse } from "@/lib/chat/gemini";
import { groqApiKey, startGroq } from "@/lib/chat/groq";
import { systemPrompt, type AssistantRole } from "@/lib/chat/prompts";
import { HOTLINES } from "@/lib/hotlines";
import { jsonError } from "@/lib/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const LOG_TAG = "ai-chat";
const rateLimited = createRateLimiter(10 * 60 * 1000, 30);

/**
 * Role-aware AlertBarangay AI. POST { messages: ChatTurn[], lang?: "en" | "fil" | "ceb" }.
 * Streams the reply as plain text. The X-Assistant-Mode header says whether the AI
 * model answered ("ai") or the built-in offline answers did ("offline").
 */
export async function POST(request: Request) {
  const session = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await session.auth.getUser();
  if (authError || !user) return jsonError("Please sign in again to use the assistant.", 401);
  if (isUserBanned(user.banned_until)) return jsonError("This account is inactive.", 403);

  const { data: profile, error: profileError } = await session.from("profiles")
    .select("role, is_active, full_name").eq("id", user.id).maybeSingle();
  if (profileError) return jsonError("We couldn't verify your account. Please try again.", 500);
  if (!profile || profile.is_active === false || !["resident", "official", "admin"].includes(profile.role)) {
    return jsonError("The assistant isn't available for this account.", 403);
  }
  const role: AssistantRole = profile.role === "resident" ? "resident" : "staff";

  const body = await request.json().catch(() => null) as { messages?: unknown; lang?: unknown } | null;
  const appLang: FaqLang = body?.lang === "fil" || body?.lang === "ceb" ? body.lang : "en";
  const messages = sanitizeChatHistory(body?.messages);
  if (!messages) return jsonError("Please type a message first.", 400);
  if (rateLimited(user.id)) return jsonError("You've sent a lot of messages. Please wait a few minutes and try again.", 429);

  const question = messages[messages.length - 1]?.content ?? "";
  const displayName = typeof profile.full_name === "string" ? profile.full_name.trim() : "";

  let context: string;
  let offline: () => string;
  if (role === "resident") {
    const snapshot = await loadResidentSnapshot(session, user.id);
    context = residentContextText(snapshot);
    offline = () => residentOfflineAnswer(question, appLang, snapshot);
  } else {
    let admin;
    try { admin = createSupabaseAdminClient(); }
    catch (error) {
      console.error(`[${LOG_TAG}] staff data unavailable`, error instanceof Error ? error.message : error);
      return jsonError("Live report data isn't available because the server is missing its Supabase configuration.", 500);
    }
    const snapshot = await loadStaffSnapshot(admin);
    context = staffContextText(snapshot);
    offline = () => staffOfflineAnswer(question, snapshot);
  }

  // Provider: Groq when GROQ_API_KEY is set (free, no card), else Gemini, else built-in answers.
  const groqKey = groqApiKey();
  const geminiKey = geminiApiKey();
  if (!groqKey && !geminiKey) return textResponse(offline(), "offline");

  const options = {
    apiKey: groqKey || geminiKey,
    systemPrompt: systemPrompt(role, context, appLang, displayName),
    messages,
    signal: request.signal,
    maxOutputTokens: role === "staff" ? 1600 : 1024,
    logTag: LOG_TAG,
  };
  const result = groqKey ? await startGroq(options) : await startGemini(options);
  if (!result.ok) {
    if (result.reason === "aborted") return new Response(null, { status: 499 });
    // Quota/outage: answer from the data and built-in help rather than failing outright.
    const note = result.reason === "rate_limited"
      ? "_The AI service is busy right now, so here's a quick answer from AlertBarangay's built-in help._\n\n"
      : "_The AI service is unavailable right now, so here's a quick answer from AlertBarangay's built-in help._\n\n";
    return textResponse(note + offline(), "offline");
  }
  return textResponse(geminiTextStream(result, request, offline, LOG_TAG), "ai");
}

const DOCUMENT_ANSWER: Record<FaqLang, string> = {
  en: "**Commonly required for barangay documents** (requirements and fees vary, so please confirm at the barangay hall):\n- **Barangay Clearance:** valid government ID, proof of residency (e.g. a utility bill), Community Tax Certificate (cedula), and the clearance fee.\n- **Certificate of Indigency:** valid ID and the purpose (e.g. medical or school assistance); usually free.\n- **Certificate of Residency:** valid ID and proof of how long you've lived in the barangay.\nCheck **Announcements** for office hours.",
  fil: "**Karaniwang kailangan sa mga dokumento ng barangay** (maaaring iba-iba ang requirements at bayad, kaya kumpirmahin sa barangay hall):\n- **Barangay Clearance:** valid ID, patunay ng paninirahan (hal. bill ng kuryente o tubig), cedula, at bayad.\n- **Certificate of Indigency:** valid ID at layunin (hal. tulong medikal o pang-eskwela); kadalasang libre.\n- **Certificate of Residency:** valid ID at patunay kung gaano ka na katagal nakatira sa barangay.\nTingnan ang **Mga Anunsyo** para sa oras ng opisina.",
  ceb: "**Kasagarang gikinahanglan sa mga dokumento sa barangay** (lahi-lahi ang requirements ug bayad, busa palihug kumpirmaha sa barangay hall):\n- **Barangay Clearance:** valid ID, pamatuod sa pagpuyo (pananglitan bill sa kuryente o tubig), cedula, ug bayad.\n- **Certificate of Indigency:** valid ID ug ang katuyoan (pananglitan tabang medikal o eskwela); kasagaran libre.\n- **Certificate of Residency:** valid ID ug pamatuod kung unsa na ka dugay nagpuyo sa barangay.\nTan-awa ang **Announcements** para sa oras sa opisina.",
};

/** Built-in answers for residents when the AI model isn't available. */
function residentOfflineAnswer(question: string, appLang: FaqLang, snapshot: ResidentSnapshot) {
  const lower = question.toLowerCase();
  const lang = detectLang(question, appLang);
  if (/clearance|indigency|indigent|residency|certificate|sertipiko|cedula|barangay id/.test(lower)) return DOCUMENT_ANSWER[lang];
  if (/hotline|number|numero|tawag|call |contact number/.test(lower)) {
    return ["**Emergency hotlines:**", "- National emergency: **911**", ...HOTLINES.map((line) => `- ${line.name}: **${line.number}**`)].join("\n");
  }
  if (/announce|anunsyo|pahibalo|balita|news/.test(lower)) return residentAnnouncementsAnswer(snapshot);
  if (/status|my report|aking ulat|akong report|update|progress|check/.test(lower)) return residentReportListAnswer(snapshot);
  return answerFromFaq(question, appLang);
}
