import { CLAUDE_LISTING, CLIENTS, GLAMA_LISTING, MCP_URL } from "./ai-clients";

/** Every client in one table: a one-click install where it has one, else its one command or setting. */
export function Clients() {
  return (
    <>
      <div className="wl-ft-table-wrap wl-ft-stack">
        <table className="wl-ft-table">
          <thead><tr><th scope="col">Client</th><th scope="col">Add WizeLens</th></tr></thead>
          <tbody>
            {CLIENTS.map((c) => (
              <tr key={c.name}>
                <th scope="row">{c.name}</th>
                <td data-label="Add WizeLens">
                  {c.href ? <a href={c.href} className="wl-btn wl-btn-ghost">Add to {c.label ?? c.name}</a> : c.code ? <code>{c.code}</code> : c.steps}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="wl-ft-after">
        The address is <code>{MCP_URL}</code>. Every client signs in with OAuth and sees only the projects you pick. WizeLens is listed
        in <a href={CLAUDE_LISTING}>Claude&apos;s connector directory</a> and on <a href={GLAMA_LISTING}>Glama</a>.
      </p>
    </>
  );
}
