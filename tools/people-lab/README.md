# The people lab

A page for looking over the people made by `src/lib/city/atlanteans.ts` before they go into the city: line-up, close up, the four bodies,
a mixed crowd, four things to do, day and night. Keep, change or drop, and notes, are saved in the page's database
(collection `picks-2`, one document a person, and `overall`).

Build it from the repo root, then put `dist/index.html` and `dist/lab.js` up as the artifact "Atlantis People Lab":

    node node_modules/vite/bin/vite.js build --config tools/people-lab/vite.config.ts

How the people are made:

- `atlanteans.ts`: the four bodies (`slight`, `lean`, `broad`, `full`), their thin outer layers, and the poses.
- `atlanteanPaint.ts`: paints a person's 256 × 256 texture. All bodies share one layout, so any paint fits any body; the
  see-through parts of the outer layers cut the outline of a skirt, coat, hair or hat. Four heads (`HEADS`, `FACES`), and
  small changes to brow, eyes and mouth in each look's `face`, keep faces apart.
- Habits: a look's `idle` sets what the hands do, how the person sits (`SIT_FOR`) and the kind of thing they say with their hands (`MANNER`).
- `atlanteanMotion.ts`: fifteen walks (`WALKS`), fourteen gestures (`GESTURES`) strung into speech, and when mouths move and eyes blink.
  The feet of a walk are placed first and the legs follow from them: move a person at `walkFor(figure, seed).speed` and no
  foot slides. "Try another walk" on the page puts any walk on any body.
- `atlanteanLooks.ts`: the first eight people, and `mixLook(seed)` for more.
- In the city: `atlanteanCrowd.ts` draws everybody in one call. Poses are worked out live and the graphics chip bends the bodies
  by them; far ones use fewer triangles (`simplify.ts`). Passers-by mix two walks each (`mixGaits`), and no gesture is made the
  same way twice.
