const ALLOWED_HOSTS = new Set(["walrus.tusky.io", "mysticyetinft.wal.app"]);

export async function GET(request: Request) {
  const src = new URL(request.url).searchParams.get("src");
  if (!src) return new Response("Missing image", { status: 400 });
  let target: URL;
  try {
    target = new URL(src);
  } catch {
    return new Response("Bad image", { status: 400 });
  }
  if (target.protocol !== "https:" || !ALLOWED_HOSTS.has(target.hostname)) {
    return new Response("Image host is not allowed", { status: 400 });
  }

  const upstream = await fetch(target, { next: { revalidate: 86_400 } });
  if (!upstream.ok) return new Response("Image unavailable", { status: 502 });
  return new Response(await upstream.arrayBuffer(), {
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "image/png",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
