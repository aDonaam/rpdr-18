import { detailProps, getLookCatalog } from "./lookDetailData";

export async function getQueenPageData(context, slug) {
  const catalog = await getLookCatalog(context);
  const queen = catalog?.appearances.find(a => a.queens?.slug === slug);
  if (!queen) return null;
  return { ...detailProps(catalog, "appearance_id", queen.appearance_id),
    queenName: queen.display_name || queen.queens.display_name, queenSlug: slug,
    queenImagePath: queen.image_path || null, categorySequenceMap: catalog.categorySequenceMap };
}
