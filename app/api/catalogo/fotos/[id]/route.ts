import { createCatalogClient } from "@/lib/server/catalog-client";
import { isCatalogPhotoId } from "@/lib/catalog-photo";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const empty = (status: number) => new Response(null, { status, headers });
  if (!isCatalogPhotoId(id) || process.env.CATALOG_REVIEW_WITHOUT_MEDIA === "1") return empty(404);

  try {
    const service = createCatalogClient();
    const { data: photo, error } = await service.from("website_live_photos")
      .select("storage_path,mime_type").eq("id", id).maybeSingle();
    if (error) return empty(503);
    if (!photo) return empty(404);

    const { data } = await service.storage.from("website-property-images").download(photo.storage_path);
    if (!data) return empty(404);
    return new Response(data, { headers: { ...headers, "Content-Type": photo.mime_type } });
  } catch {
    return empty(503);
  }
}
