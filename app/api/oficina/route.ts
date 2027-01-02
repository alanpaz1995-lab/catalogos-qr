import { supabaseAdmin } from "@/lib/supabase/server";
import { readFile } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const headers = {
    "Cache-Control": "private, no-store",
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff"
  };

  const deny = (status: number) =>
    new Response("Sin acceso", { status, headers });

  try {
    const token = /^Bearer\s+(\S+)$/i.exec(
      req.headers.get("authorization") || ""
    )?.[1];

    if (!token) return deny(401);

    const { data: { user }, error } =
      await supabaseAdmin.auth.getUser(token);

    if (error || !user) return deny(401);

    const [owner, access] = await Promise.all([
      supabaseAdmin
        .from("empresas")
        .select("id")
        .eq("auth_user_id", user.id)
        .eq("id", 1)
        .maybeSingle(),

      supabaseAdmin
        .from("op_accesos")
        .select("habilitado")
        .eq("usuario_id", user.id)
        .maybeSingle()
    ]);

    if (owner.error || access.error) return deny(503);

    if (!owner.data || access.data?.habilitado !== true)
      return deny(403);

    if (new URL(req.url).searchParams.has("check"))
      return new Response(null, { status: 204, headers });

    const html = await readFile(
      path.join(process.cwd(), "app/api/oficina/sala.html"),
      "utf8"
    );

    const bytes = new TextEncoder().encode(
      html.replace("oficina-local-v1", "oficina-v1-" + user.id)
    );

    let offset = 0;

    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= bytes.length) {
          controller.close();
          return;
        }

        const end = Math.min(offset + 65536, bytes.length);
        controller.enqueue(bytes.subarray(offset, end));
        offset = end;
      }
    });

    return new Response(stream, { headers });

  } catch {
    return deny(503);
  }
}