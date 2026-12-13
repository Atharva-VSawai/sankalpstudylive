"use client"

import { useEffect, useRef, useState } from "react"
import { Pause, Play, MicOff, SkipForward } from "lucide-react"

const scenes = ["middle", "right", "left"]

export function StudyPreview() {
  const panel = useRef<HTMLDivElement>(null)
  const [preference, setPreference] = useState<boolean>()
  const [playing, setPlaying] = useState(false)
  const [scene, setScene] = useState(0)

  useEffect(() => {
    const container = panel.current!
    const videos = Array.from(container.querySelectorAll("video"))
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    const mobile = window.matchMedia("(max-width: 639px)")
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    let visible = false
    let generation = 0

    function sync() {
      const current = ++generation
      const start = visible && !document.hidden && (preference ?? (!reduced.matches && !connection?.saveData))
      setPlaying(start)
      videos.forEach((video, index) => {
        if (!start || (mobile.matches && index !== 1)) {
          video.pause()
          return
        }
        const source = mobile.matches ? scenes[scene] : video.dataset.scene
        const path = `/study/${source}.mp4`
        if (video.getAttribute("src") !== path) video.src = path
        video.play().catch(() => {
          if (generation === current) {
            videos.forEach(item => item.pause())
            setPreference(false)
            setPlaying(false)
          }
        })
      })
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    observer.observe(container)
    document.addEventListener("visibilitychange", sync)
    reduced.addEventListener("change", sync)
    mobile.addEventListener("change", sync)
    return () => {
      generation++
      observer.disconnect()
      document.removeEventListener("visibilitychange", sync)
      reduced.removeEventListener("change", sync)
      mobile.removeEventListener("change", sync)
      videos.forEach(video => video.pause())
    }
  }, [preference, scene])

  return (
    <div ref={panel} className="study-preview" role="group" aria-label="Illustration of students in a silent video room">
      {["left", "middle", "right"].map(position => (
        <div key={position} className="study-frame">
          <video aria-hidden="true" muted loop playsInline preload="none"
            poster={`/study/${position}.webp`} data-scene={position} />
          {position === "middle" ? (
            <div className="absolute inset-x-3 bottom-3 flex items-center justify-between text-white">
              <span className="flex items-center gap-2 rounded-full bg-black/65 px-3 py-2 text-sm font-medium sm:max-md:text-xs sm:max-md:px-2"><MicOff size={16} /> Room preview</span>
              <button className="ml-auto mr-1 grid size-11 place-items-center rounded-full bg-black/65 sm:hidden"
                aria-label="Play next study scene" onClick={() => {
                  setScene((scene + 1) % scenes.length)
                  setPreference(true)
                }}>
                <SkipForward size={18} />
              </button>
              <button className="grid size-11 place-items-center rounded-full bg-black/65 hover:bg-black/85 focus-visible:outline-2"
                aria-label={playing ? "Pause room preview" : "Play room preview"}
                onClick={() => setPreference(!playing)}>
                {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
              </button>
            </div>
          ) : <MicOff aria-hidden className="absolute bottom-4 left-4 size-9 rounded-full bg-black/60 p-2 text-white" />}
        </div>
      ))}
    </div>
  )
}
