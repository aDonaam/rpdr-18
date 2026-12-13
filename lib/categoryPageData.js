import { detailProps, getLookCatalog } from "./lookDetailData";

export async function getCategoryPageData(context, slug) {
  const catalog = await getLookCatalog(context);
  const category = catalog?.categories.find(c => c.slug === slug);
  if (!category) return null;
  return { ...detailProps(catalog, "category_id", category.category_id), categoryName: category.display_name, categorySlug: slug };
}
