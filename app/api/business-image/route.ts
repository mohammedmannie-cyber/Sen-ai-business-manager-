import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_IMAGE_HOSTS = new Set(["www.virtualtourist.com", "shop.mango.com", "seaplaza.sn", "www.seaplaza.sn"]);

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("src");
  if (!raw) return NextResponse.json({ error: "Missing image source" }, { status: 400 });

  let source: URL;
  try {
    source = new URL(raw);
  } catch {
    return NextResponse.json({ error: "Invalid image source" }, { status: 400 });
  }

  if (source.protocol !== "https:" || !ALLOWED_IMAGE_HOSTS.has(source.hostname)) {
    return NextResponse.json({ error: "Image host is not allowed" }, { status: 403 });
  }

  try {
    const response = await fetch(source.toString(), {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SENAI-BusinessManager/1.0)",
        "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        "Referer": "https://www.virtualtourist.com/"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
      cache: "force-cache",
      next: { revalidate: 86400 }
    });

    if (!response.ok) {
      return NextResponse.json({ error: "The original image host did not return the image", upstreamStatus: response.status }, { status: 502 });
    }

    const contentType = response.headers.get("content-type") ?? "application/octet-stream";
    if (!contentType.startsWith("image/")) {
      return NextResponse.json({ error: "The source did not return an image", contentType }, { status: 502 });
    }

    return new NextResponse(response.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch {
    return NextResponse.json({ error: "Could not retrieve the original business image" }, { status: 502 });
  }
}
