import styles from "../styles/OverallApproval.module.css";

export default function OverallApproval({ percentage, totalVotes, ranking, error }) {
  const formattedVotes = totalVotes?.toLocaleString("en-US");
  return (
    <section className={styles.approval}>
      {error ? <p>Approval data could not be loaded.</p> : (
        <>
          <div className={styles.stats}>
            <p className={percentage == null ? `${styles.percentage} ${styles.unavailable}` : styles.percentage}>
              {percentage == null ? "Unavailable" : `${percentage.toFixed(1)}%`}
            </p>
            <p className={styles.votes}>
              <span className={formattedVotes.length > 15 ? styles.longCount : undefined}>{formattedVotes}</span>
              <span>total {totalVotes === 1 ? "vote" : "votes"}</span>
            </p>
          </div>
          {ranking && <p className={styles.ranking}>{ranking}</p>}
        </>
      )}
    </section>
  );
}
