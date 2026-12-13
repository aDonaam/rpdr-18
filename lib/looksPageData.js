import { getLookCatalog } from "./lookDetailData";

export async function getLooksPageData(context) {
  const catalog = await getLookCatalog(context);
  return catalog && { initialLooks: catalog.looks, categorySequenceMap: catalog.categorySequenceMap };
}
