import Link from "next/link";
import LogoutButton from "./LogoutButton";
import { useSession } from "../lib/session";

export default function HubAuth({ buttonStyle }) {
  const { user, sessionPending } = useSession();
  const username = user?.username;

  return (
    <div className="hub-auth-area" style={styles.area}>
      {sessionPending && <span role="status" style={styles.pending}>Checking login…</span>}
      {user !== undefined && (username ? (
        <div style={styles.loggedInGroup}>
          <span style={styles.loggedInText}>Logged in as: <strong>{username}</strong></span>
          <LogoutButton style={buttonStyle} />
        </div>
      ) : (
        <Link href="/login" style={buttonStyle}>Log in</Link>
      ))}
    </div>
  );
}

const styles = {
  area: {
    // Reserve the login button's line height, padding and borders from SSR.
    fontSize: "20px",
    minHeight: "calc(1lh + 22px)",
    marginTop: "24px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  pending: {
    opacity: 0.8,
  },
  loggedInGroup: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "14px",
    flexWrap: "wrap",
  },
  loggedInText: {
    fontSize: "24px",
  },
};
