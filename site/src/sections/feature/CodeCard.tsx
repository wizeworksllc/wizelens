import { CopyButton } from "@/sections/install/Install";
import { tokenize } from "@/sections/install/highlight";

// A dark code card with the file name and a copy button, in the same colors as the home page's install section.
export function CodeCard({ file, code }: { file: string; code: string }) {
  return (
    <div className="wl-editor wl-ft-code">
      <div className="wl-editor-bar"><span>{file}</span><CopyButton text={code} /></div>
      <pre className="wl-code">
        {code.split("\n").map((line, i) => (
          <span key={i} className="wl-code-line">
            <i className="wl-code-n" aria-hidden>{i + 1}</i>
            {tokenize(line).map((t, j) => <span key={j} className={`wl-tk-${t.kind}`}>{t.text}</span>)}
            {"\n"}
          </span>
        ))}
      </pre>
    </div>
  );
}
