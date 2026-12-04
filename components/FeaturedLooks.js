import RunwayCarousel from "./RunwayCarousel";
import styles from "../styles/FeaturedLooks.module.css";

export default function FeaturedLooks({ selection, franchiseSlug, seasonNumber }) {
  const rankCounts = new Map();
  for (const { rank } of selection.items ?? []) {
    rankCounts.set(rank, (rankCounts.get(rank) ?? 0) + 1);
  }
  const items = (selection.items ?? []).map((look) => {
    const name = look.display_name || look.queen;
    return {
      id: look.id,
      imageSrc: look.imageSrc,
      imageAlt: `${name} — ${look.category}`,
      name,
      category: look.category,
      note: look.lookNote,
      queenSlug: look.queenSlug,
      categorySlug: look.categorySlug,
      franchiseSlug,
      seasonNumber,
      label: `Public rank: #${look.rank}${look.tied ? ` (${rankCounts.get(look.rank)}-way tie)` : ""}`,
      details: `Public approval: ${look.percentage.toFixed(1)}% (${look.total.toLocaleString("en-US")} votes)`,
    };
  });
  return (
    <section className={styles.featured} aria-label="Featured runway looks">
      {selection.error ? <p>Featured runway looks could not be loaded.</p> :
        <RunwayCarousel items={items} label="Highest rated looks from" franchiseSlug={franchiseSlug} seasonNumber={seasonNumber} emptyMessage="No runway looks have enough votes yet." />}
    </section>
  );
}
