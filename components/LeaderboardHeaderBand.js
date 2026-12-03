import styles from "../styles/LeaderboardHeaderBand.module.css";

export default function LeaderboardHeaderBand({ title }) {
  return <h3 className={styles.band}>{title}</h3>;
}
