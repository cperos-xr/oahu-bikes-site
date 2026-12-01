import { TEXT_HEADERS, llmsTxt } from "@/lib/aiMirror";

export const dynamic = "force-static";

export function GET() {
  return new Response(llmsTxt(), { headers: TEXT_HEADERS });
}
