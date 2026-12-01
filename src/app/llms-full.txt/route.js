import { TEXT_HEADERS, indexMd, llmsTxt } from "@/lib/aiMirror";

export const dynamic = "force-static";

export function GET() {
  return new Response(`${llmsTxt()}\n---\n\n${indexMd()}`, { headers: TEXT_HEADERS });
}
