# Signed-in web review · 13 December 2026

Reviewed the local site with synthetic account data before editing. Captured desktop views at 1366 × 870. The initial fixtures for community detail, profile and summary were incomplete and were corrected before evaluating those pages. The live room review covers connection failure only. Admin, payments and a connected video session were outside the student UI check.

| Screen | What stood out | Design decision |
| --- | --- | --- |
| Dashboard | Three calls to action competed, including a retry when General Study was unavailable. Five stacked widgets left a nearly empty column. | Lead with solo study and room discovery. Keep direct General Study entry beside live rooms when available. Group weekly detail under a disclosure. |
| Navigation | Search ignored the query. Mobile hid the journal and friends. | Group desktop links by task, add a searchable More menu and make Enter open the selected result. |
| Solo study | Round zero and repeated preset captions made setup harder to scan. | Keep timer digits stable, describe presets once and show completed rounds. |
| Rooms and communities | Cards had excess padding, the live filter repeated itself and membership actions were easy to miss. | Use flexible columns, clear filter state, separate room entry and membership actions, and compact covers. |
| Profile, journal and friends | Profile banners floated inside cards, statistics consumed the phone viewport and automatic search focus could open the keyboard. | Align covers, compact history totals and let the user focus search. |
| Leaderboard and notifications | A technical explanation distracted from ranking filters. Empty notifications already had a clear message. | Explain the comparison, retain the notification empty state and make the header bell accessible. |
| Settings, onboarding, community detail, summary and plan prompt | Dense forms and varying title sizes shared the same navigation. | Apply the shared font, title hierarchy, field spacing and motion. Keep existing flows. |

[Carbon typography](https://www.carbondesignsystem.com/building-blocks/foundations/typography/type-sets) informed the distinction between headings, controls and supporting labels. [web.dev animation guidance](https://web.dev/articles/animations-guide) informed the 200 ms opacity and transform transition. [W3C guidance](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) informed the reduced-motion check.

Checked light desktop, phone layouts at 375 pixels, and ten dark screens at 360 pixels with reduced motion. No document overflow on those ten screens. Verified keyboard search, mobile More, timer task retention and expanded dashboard details. Local captures are in audit-output/member-review. The earlier dashboard has fewer sample records than the final desktop view.
