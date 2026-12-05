import styles from "../styles/LeaderboardHeaderBand.module.css";

export default function LeaderboardHeaderBand({ title, action }) {
  if (action) {
    return (
      <div className={`${styles.band} ${styles.withAction}`} data-header-band>
        <h3>{title}</h3>
        <div className={styles.action}>{action}</div>
      </div>
    );
  }
  return <h3 className={styles.band}>{title}</h3>;
}
