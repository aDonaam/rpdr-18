import { supabaseAdmin } from "./supabaseAdmin";

async function readLookData(categories) {
  const categoryIds = categories.map((category) => category.category_id);
  if (!categoryIds.length) return {};

  const { data: looksData, error: looksError } = await supabaseAdmin
    .from("looks")
    .select("id, appearance_id, display_name, sequence, image_path, look_note, category_id")
    .in("category_id", categoryIds)
    .order("sequence", { ascending: true });
  if (looksError || !looksData) return {};

  const lookIds = looksData.map((look) => look.id);
  const { data: allVotesData } = lookIds.length
    ? await supabaseAdmin.from("votes").select("look_uuid, vote").in("look_uuid", lookIds)
    : { data: [] };
  return { looksData, allVotesData };
}

export async function getLooksPageData(context) {
  if (!await context.destination) return null;

  const categoriesRequest = context.getCategories();
  const [appearances, categories, { looksData, allVotesData }] = await Promise.all([
    context.getAppearances(),
    categoriesRequest,
    categoriesRequest.then(readLookData),
  ]);

  if (!looksData) {
    return {
      initialLooks: [],
      initialPublicApproval: null,
      initialUserApproval: null,
      categorySequenceMap: {},
    };
  }

  const appearanceById = {};
  appearances.forEach((app) => {
    appearanceById[app.appearance_id] = app;
  });
  const categoryById = {};
  categories.forEach((category) => {
    categoryById[category.category_id] = category;
  });

  // Step 5: Calculate approval % and vote count for each look
  const lookStats = {};
  (allVotesData || []).forEach((row) => {
    if (!lookStats[row.look_uuid]) lookStats[row.look_uuid] = { toot: 0, total: 0 };
    if (row.vote === "TOOT") lookStats[row.look_uuid].toot += 1;
    lookStats[row.look_uuid].total += 1;
  });

  // Step 6: Attach stats to looks
  let looksWithStats = (looksData || []).map((look) => {
    const stats = lookStats[look.id] || { toot: 0, total: 0 };
    const appearance = appearanceById[look.appearance_id];
    const category = categoryById[look.category_id];
    const appearanceDisplayName = appearance?.display_name || appearance?.queens?.display_name || look.display_name || "";
    return {
      ...look,
      appearanceDisplayName,
      queenSlug: appearance?.queens?.slug || null,
      categoryDisplayName: category?.display_name || "",
      categorySlug: category?.slug || null,
      overallApproval:
        stats.total > 0 ? Math.round((stats.toot / stats.total) * 100) : null,
      overallVoteCount: stats.total,
    };
  });

  // Step 7: Build category sequence map for chronological ordering
  const categorySequenceMap = {};
  categories.forEach((cat) => {
    categorySequenceMap[cat.category_id] = cat.sequence;
  });

  // Sort by category sequence (normalized), then by look sequence within category
  // For looks with null sequence, sort alphabetically by display_name
  looksWithStats.sort((a, b) => {
    const catSeqA = categorySequenceMap[a.category_id] || 999;
    const catSeqB = categorySequenceMap[b.category_id] || 999;

    if (catSeqA !== catSeqB) return catSeqA - catSeqB;

    // Within same category: sort by look sequence if present, otherwise alphabetically
    const lookSeqA = a.sequence !== null ? a.sequence : 999;
    const lookSeqB = b.sequence !== null ? b.sequence : 999;

    if (lookSeqA !== 999 || lookSeqB !== 999) {
      if (lookSeqA !== lookSeqB) return lookSeqA - lookSeqB;
    }

    // Both have null sequence: alphabetize by normalized appearance name
    return (a.appearanceDisplayName || "").localeCompare(b.appearanceDisplayName || "");
  });

  // Step 8: Calculate public approval for all looks in this season
  let publicToots = 0, publicTotal = 0;
  looksWithStats.forEach((look) => {
    if (look.overallApproval !== null) {
      const tootCount = Math.round((look.overallApproval / 100) * look.overallVoteCount);
      publicToots += tootCount;
      publicTotal += look.overallVoteCount;
    }
  });
  const publicApprovalPct = publicTotal > 0 ? (publicToots / publicTotal) * 100 : null;

  return {
    initialLooks: looksWithStats,
    initialPublicApproval: publicApprovalPct,
    initialUserApproval: null,
    categorySequenceMap: categorySequenceMap,
  };
}
