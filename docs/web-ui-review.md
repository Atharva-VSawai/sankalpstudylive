# Sankalp web experience review · 13 December 2026

## What changes the first visit

| Issue | Decision | How to check |
| --- | --- | --- |
| The original illustration and two separate guest links left the room experience unclear. | Give the guest path priority. Put the ten-minute limit alongside it. Keep the signup path available in the header. | Selecting the guest action opens room search without starting a session. |
| A generated student could be mistaken for a current participant. | Label the footage as a preview and keep the live list separate and API-driven. | Empty rooms must never acquire generated people or counts. |
| Small labels and several grids competed for attention. | Raise the shared small type sizes from 12/14 to 14/15.5 pixels at default zoom. Remove the duplicate exam ticker and statistics tiles. Group the timer and streak information into a short ordered list. | Check narrow headers, labels, long exam names and search with no results. |
| A nine-video gallery would demand scrolling and compete with room discovery. | Cut the repeated writing shot out of the longer clip. Interleave laptop, reading and handwriting scenes with overlapping fades. Use three frames at larger widths and one selectable frame on phones. | At phone widths only the selected loop should run. Pause, change tabs and scroll offscreen. |
| A forced autoplay experience can interfere with reading. | Use silent, inline H.264, WebP posters, explicit pause, visibility checks and opt-in playback for reduced motion or a reported data-saving preference. | With reduced motion enabled, no MP4 source should be assigned before interaction. |

## Reference review

- [StudyStream home](https://www.studystream.live/) and [Focus Room](https://www.studystream.live/focus-room) put room entry ahead of extended explanations. Sankalp can go further by telling guests what happens before the first click.
- [How it works](https://www.studystream.live/how-it-works) explains the experience by activity. The [Pomodoro page](https://www.studystream.live/pomodoro) puts the timer above the explanatory text. Preserve that distinction between discovery and focus. Keep promotional motion out of actual sessions.
- [Community](https://www.studystream.live/community), [Rules](https://www.studystream.live/rules) and [Contact](https://www.studystream.live/contact-us) separate joining, expectations and support. Camera defaults, guest limitations and time allowances are the immediate questions to answer here.
- [Mobile](https://www.studystream.live/download-mobile-app), [Blog](https://www.studystream.live/blog) and [AI Builders](https://www.studystream.live/ai-builders) serve different audiences. Keep the main call to action specific to studying. The public terms and privacy links were also checked. The cookies link returned home. The sitemap was unavailable and the app returned no readable page content. This review covers public navigation destinations, excluding individual articles and private flows.
- [Focusmate](https://www.focusmate.com/) explains a session through a sequence of actions. [Study Together](https://www.studytogether.com/) foregrounds studying with others. For Sankalp the differentiator is finding people studying for the same exam.
- [Google web.dev video performance](https://web.dev/learn/performance/video-performance/) and [W3C guidance on pausing motion](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html) informed asset loading, playback controls and poster treatment.

## Remaining checks

Measure guest room selection and actual admission separately before drawing conclusions about conversion. Test physical iOS and Android devices under constrained bandwidth. Check authenticated dashboards, leaderboards and in-room controls with long names and large system fonts because the shared typography scale affects them too.
