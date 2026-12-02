// Kept for older app builds that still call /api/resident/chat; the role-aware
// assistant lives at /api/ai/chat.
export { POST } from "@/app/api/ai/chat/route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
