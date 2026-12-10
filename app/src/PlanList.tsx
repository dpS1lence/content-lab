/** Home: one box to type an idea, and every plan below it. */
import { useEffect, useState } from "react";
import { ago, api, type PlanSummary } from "./api";
import { funnelBg, statusBg } from "./bg";
import { useLab } from "./lab";
import { t } from "./i18n";
import { Busy, Chip, DrawPicker, useDrawPrefs } from "./ui";

const example = () =>
  t("I'm at the gym, a dumbbell rolls onto my foot and I overreact like it's a movie injury. Behind me, four people in suits who clearly don't belong in a gym keep working out. Where I land there's a laptop, and the video turns into a 5-second ad for our product.");

export const PlanList = () => {
  const { rev, go, status } = useLab();
  const [plans, setPlans] = useState<PlanSummary[] | null>(null);
  const [idea, setIdea] = useState("");
  const prefs = useDrawPrefs();

  useEffect(() => void api.plans().then(setPlans), [rev]);

  return (
    <main className="page">
      <section className="composer-card">
        <h1>{t("What's the video?")}</h1>
        <p className="muted">{t("Describe it like you're telling a friend. Messy is fine. You get a shot-by-shot storyboard with sketches, a shoot-day plan and a script.")}</p>
        <textarea
          rows={5}
          value={idea}
          placeholder={example()}
          onChange={(e) => setIdea(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (document.querySelector(".composer-card .primary") as HTMLButtonElement)?.click();
          }}
        />
        <div className="row">
          <DrawPicker prefs={prefs} />
          <div className="grow" />
          {!idea ? <button className="ghost" onClick={() => setIdea(example())}>{t("Use the example")}</button> : null}
          <Busy
            className="primary big"
            disabled={!idea.trim() || !status?.llm.ok}
            title={status?.llm.ok ? "⌘ + Enter" : status?.llm.hint}
            busyText={t("Planning the shots… (~1-2 min)")}
            onClick={async () => {
              const p = await api.createPlan({ idea, draw: prefs.provider, style: prefs.style });
              setIdea("");
              go(`#/plan/${encodeURIComponent(p.id)}`);
            }}
          >
            {t("Make storyboard")}
          </Busy>
        </div>
        {status && !status.llm.ok ? <p className="error">{status.llm.hint}</p> : null}
      </section>

      {plans === null ? (
        <p className="muted center">{t("Loading…")}</p>
      ) : plans.length ? (
        <section className="plans">
          {plans.map((p) => (
            <a key={p.id} className="plan-card" href={`#/plan/${encodeURIComponent(p.id)}`}>
              <div className="cover">{p.cover ? <img src={p.cover} alt="" loading="lazy" /> : null}</div>
              <div className="meta">
                <strong>{p.title}</strong>
                <div className="chips">
                  <Chip tone={p.status}>{statusBg(p.status)}</Chip>
                  <Chip>{funnelBg(p.funnel)}</Chip>
                  {p.score != null ? <Chip tone="score">{t("score {n}", { n: p.score })}</Chip> : null}
                </div>
                <span className="muted small">{t("{n} shots · {ago}", { n: p.shots, ago: ago(p.updated) })}</span>
              </div>
            </a>
          ))}
        </section>
      ) : (
        <p className="muted center">{t("No plans yet. Write an idea above or take one from")} <a href="#/ideas">{t("Ideas")}</a>.</p>
      )}
    </main>
  );
};
