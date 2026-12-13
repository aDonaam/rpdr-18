import { displayPercent } from "../lib/exactStats.mjs";
import styles from "../styles/OverallApproval.module.css";

export function OverallStats({ numerator, count, countLabel, ranking }) {
  const percentage = displayPercent(numerator, count);
  const formattedCount = count.toLocaleString("en-US");
  return (
    <section className={styles.approval}>
      <div className={styles.stats}>
        <p className={percentage == null ? `${styles.percentage} ${styles.unavailable}` : styles.percentage}>
          {percentage == null ? "Unavailable" : `${percentage}%`}
        </p>
        <p className={styles.votes}>
          <span className={formattedCount.length > 15 ? styles.longCount : undefined}>{formattedCount}</span>
          <span>{countLabel}</span>
        </p>
      </div>
      {ranking && <p className={styles.ranking}>{ranking}</p>}
    </section>
  );
}

export default function OverallApproval({ toots, totalVotes, ranking, error }) {
  if (error) return <section className={styles.approval}><p>Approval data could not be loaded.</p></section>;

  return <OverallStats numerator={toots} count={totalVotes} countLabel={totalVotes === 1 ? "total vote" : "total votes"} ranking={ranking} />;
}
