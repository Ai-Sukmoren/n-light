"use client";

import { useState } from "react";
import type { Question } from "@/lib/academy";

type Copy = { title: string; intro: string; note: string; correct: string; incorrect: string; score: string; reset: string };

/** Practice questions with instant explanations. Answers live only in this component's state: nothing is sent or saved. */
export function Practice({ questions, copy }: { questions: Question[]; copy: Copy }) {
  const [picked, setPicked] = useState<Record<string, number>>({});
  const answered = Object.keys(picked).length;
  const right = questions.filter((q) => picked[q.id] === q.answer).length;
  return (
    <section id="practice" aria-labelledby="practice-title" className="scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="practice-title" className="text-xl font-bold text-forest">{copy.title}</h2>
          <p className="text-sm text-ink/70">{copy.intro}</p>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-sm text-ink/70" data-testid="practice-score">{copy.score} {right}/{questions.length}</p>
          {answered > 0 && (
            <button type="button" onClick={() => setPicked({})} className="min-h-11 rounded-full border border-forest/40 px-4 text-sm font-medium text-forest">
              {copy.reset}
            </button>
          )}
        </div>
      </div>
      <p className="mt-1 text-xs text-ink/65">{copy.note}</p>
      <ol className="mt-4 space-y-4">
        {questions.map((q, qi) => {
          const choice = picked[q.id];
          const done = choice !== undefined;
          const ok = choice === q.answer;
          return (
            <li key={q.id} className="rounded-2xl border border-forest/10 bg-white/80 p-4">
              <fieldset>
                <legend className="font-medium text-ink">{qi + 1}. {q.prompt}</legend>
                <div className="mt-3 grid gap-2">
                  {q.choices.map((c, ci) => {
                    const mark = done && ci === q.answer ? "border-forest bg-sage-100" : done && ci === choice ? "border-red-700 dark:border-red-300" : "border-forest/20";
                    return (
                      <label key={ci} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm ${mark}`}>
                        <input
                          type="radio"
                          name={q.id}
                          checked={choice === ci}
                          onChange={() => setPicked((p) => ({ ...p, [q.id]: ci }))}
                          className="size-4 accent-forest"
                        />
                        {c}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <p aria-live="polite" className="mt-3 text-sm" data-testid={`explain-${q.id}`}>
                {done && (
                  <>
                    <strong className={ok ? "text-forest" : "text-red-800 dark:text-red-300"}>{ok ? copy.correct : copy.incorrect}</strong>{" "}
                    <span className="text-ink/80">{q.explain}</span>
                  </>
                )}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
