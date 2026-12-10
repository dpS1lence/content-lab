/** Small shared pieces: a busy button and a chip. */
import { useState, type ReactNode } from "react";
import { t } from "./i18n";

/** A button that shows a spinner while its async action runs and reports errors inline. */
export const Busy = ({ onClick, children, className, disabled, title, busyText }: { onClick: () => Promise<unknown>; children: ReactNode; className?: string; disabled?: boolean; title?: string; busyText?: string }) => {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <>
      <button
        className={className}
        disabled={disabled || busy}
        title={title}
        onClick={async () => {
          setBusy(true);
          setErr("");
          try {
            await onClick();
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <><span className="spin" /> {busyText ?? t("Working…")}</> : children}
      </button>
      {err ? <span className="error">{err}</span> : null}
    </>
  );
};

export const Chip = ({ children, tone }: { children: ReactNode; tone?: string }) => <span className={`chip ${tone ?? ""}`}>{children}</span>;
