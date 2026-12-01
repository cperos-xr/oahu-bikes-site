import { MARKDOWN_HEADERS, indexMd } from "@/lib/aiMirror";

export const dynamic = "force-static";

export function GET() {
  return new Response(indexMd(), { headers: MARKDOWN_HEADERS });
}
