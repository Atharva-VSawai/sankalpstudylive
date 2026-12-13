"use client"

import { useState } from "react"
import { ArrowRight, Coffee, Headphones, Timer } from "lucide-react"
import { Link } from "@/lib/router"
import { Button } from "@/components/ui/button"
import { AmbientSounds } from "../ambient-sounds"
import { studyPresets } from "../study-presets"

const examples = [
  "Test yourself on ten flashcards. Set aside the ones you miss for your next round.",
  "Solve a short practice set. Mark any question that slows you down and revisit it after your break.",
  "Take a timed mock section. Leave the last few minutes to check your answers.",
]

export function StudyTools() {
  const [choice, setChoice] = useState(1)
  const [focus, rest] = studyPresets[choice]
  return (
    <section id="pomodoro" tabIndex={-1} className="mx-auto max-w-6xl space-y-16 px-5 py-16 sm:px-8 md:space-y-24 md:py-24">
      <div className="tool-row">
        <div>
          <p className="flex items-center gap-2 font-medium text-primary"><Timer size={20} /> Pomodoro</p>
          <h2 className="mt-4 text-4xl font-semibold tracking-tight lg:text-5xl">How much time do you have?</h2>
          <p className="mt-5 text-lg leading-relaxed text-muted-foreground">Choose a focus block to preview a study plan. In Solo Study, the timer switches to a break when the block ends.</p>
          <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Focus length">
            {studyPresets.map(([minutes], index) => (
              <button key={minutes} aria-pressed={index === choice} onClick={() => setChoice(index)}
                className="h-11 rounded-full border px-4 font-medium transition-colors hover:bg-secondary aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                {minutes} min
              </button>
            ))}
          </div>
          <Button asChild className="mt-6 h-12 rounded-full px-6"><Link to={`/study?focus=${focus}`}>Open Solo Study <ArrowRight /></Link></Button>
        </div>
        <div className="timer-scene tool-scene" aria-live="polite" aria-atomic="true">
          <div key={focus} className="timer-example">
            <span className="text-sm font-medium tracking-widest uppercase">Focus</span>
            <strong className="text-6xl font-semibold tabular-nums tracking-tight">{focus}:00</strong>
            <span className="flex items-center gap-2 text-sm"><Coffee size={17} /> {rest} min break</span>
          </div>
          <p className="mt-6 max-w-sm text-center leading-relaxed text-white">{examples[choice]}</p>
        </div>
      </div>
      <div className="tool-row">
        <div className="md:order-last">
          <p className="flex items-center gap-2 font-medium text-primary"><Headphones size={20} /> Ambient sounds</p>
          <h2 className="mt-4 text-4xl font-semibold tracking-tight lg:text-5xl">Rain or rolling waves?</h2>
          <p className="mt-5 text-lg leading-relaxed text-muted-foreground">Try a sound while you read. Adjust the volume until it fades into the background, or tap the same sound again for silence.</p>
          <p className="mt-4 text-muted-foreground">You’ll find these sounds in Solo Study and live rooms.</p>
        </div>
        <div className="sound-scene tool-scene">
          <div className="w-full max-w-sm"><AmbientSounds compact /></div>
        </div>
      </div>
    </section>
  )
}
