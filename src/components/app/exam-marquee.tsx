"use client"

import { useState } from "react"

const EXAMS = ["GATE", "JEE", "NEET", "UPSC", "CAT", "SSC", "Banking", "MPSC", "Placements", "DSA", "General Study"]

export function ExamMarquee() {
  const [paused, setPaused] = useState(false)
  return (
    <section aria-label="Study tracks" className="border-y bg-card/30">
      <div className="group relative overflow-hidden py-3">
        <div data-exam-marquee className="flex w-max motion-reduce:w-auto" style={{ animationPlayState: paused ? "paused" : undefined }}>
          {[false, true].map((duplicate) => (
            <ul key={String(duplicate)} aria-hidden={duplicate || undefined} className={`flex shrink-0 gap-8 pr-8 ${duplicate ? "motion-reduce:hidden" : "motion-reduce:shrink motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-3 motion-reduce:px-4"}`}>
              {EXAMS.map((exam) => (
                <li key={exam} className="whitespace-nowrap text-sm font-semibold text-muted-foreground">{exam}</li>
              ))}
            </ul>
          ))}
        </div>
      </div>
      <button type="button" aria-pressed={paused} onClick={() => setPaused((value) => !value)} className="mx-auto mb-2 block rounded px-2 py-1 text-xs text-muted-foreground underline motion-reduce:hidden">
        {paused ? "Play exam names" : "Pause exam names"}
      </button>
      <style jsx>{`
        @keyframes marquee {
          to { transform: translateX(-50%); }
        }
        [data-exam-marquee] { animation: marquee 30s linear infinite; }
        .group:hover [data-exam-marquee] { animation-play-state: paused; }
        @media (prefers-reduced-motion: reduce) {
          [data-exam-marquee] { animation: none; }
        }
      `}</style>
    </section>
  )
}
