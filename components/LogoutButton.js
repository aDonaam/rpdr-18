import { sessionRequest, useSession } from "../lib/session";

export default function LogoutButton({ style }) {
  const { beginSessionChange } = useSession();

  async function signOut() {
    const { finish, signal } = beginSessionChange("logout");
    try {
      const response = await sessionRequest("/api/rr-logout", {}, undefined, signal);
      finish(response.ok && (await response.json()).success === true ? null : undefined);
    } catch {
      finish();
    }
  }

  return (
    <button type="button" onClick={signOut}
      style={{ background: "none", border: 0, padding: 0, font: "inherit", cursor: "pointer", ...style }}>
      Log out
    </button>
  );
}
