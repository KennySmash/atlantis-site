# City speed test

A page that runs the real city scene (`src/lib/city`) on any device, times every frame and saves the results. Hosted as a
private Claude artifact: https://claude.ai/artifact/BXrzcTYTF2vNhZdaskx8KF. Only its owner, signed in, can save results.
Keep it private: a public link would not get the models, and could save nothing.

    node node_modules/vite/bin/vite.js build -c tools/city-device-test/vite.config.ts      # from the repo's root, to dist/

Then upload `dist/` over the artifact. Rebuild after a new export: `dist/` holds its own copy of `static/city`.

The test, all at full quality: the ride down the avenue by day and back by night, then the end view by night and day with
edges at 0, 2 and 4 samples. A device that stays slower than the page allows (`SLOW_FRAME_S`) is timed without the occluders and with hardly any
pixels, which tells where its time goes, and then goes on through the lighter mode's levels (`levelNeeded`, `levelHolds30`). Each stage is saved as it ends (`runs/<id>`), so a crash still leaves what came before it.

Results of 28 December 2026, before the occluders and the present lighter mode (`build` missing in the result):

| Device                                 | Day / night, fps             | Lightest mode of the time |
| -------------------------------------- | ---------------------------- | ------------------------- |
| Android phone (412×892)                | 58 / 60, and 60 at 4 samples | not needed                |
| Android tablet (1264×843)              | 14 / 11                      | 18                        |
| Chromebook (Intel N series, 1920×1080) | 8 / 7                        | 11                        |

Second round (`build` 2: with the occluders and a lighter mode down to half sharpness):

| Device           | Full quality, day / night, fps          | Lightest mode |
| ---------------- | --------------------------------------- | ------------- |
| Galaxy S25 Ultra | 116 / 120, and 120 at 4 samples         | not needed    |
| Android tablet   | 7 / 5 with 2 samples, 14 / 11 with none | 24            |

The occluders do nothing for the tablet (14.1 fps with and without), smoothing halves its speed, and with hardly any pixels
it runs at 60. Hence `build` 3: cheaper pixels, a last step at 42% sharpness, and a level picked before the scene shows.

Third round (`build` 3): the tablet holds 30 at the last step, 36 fps by day, 32 by night and 43 on the ride back to the well.
It stopped for six seconds while the shaders were built for the first frame; `build` 4 has them built off the main thread.

Fourth round (`build` 4): the Chromebook, 11 at best in the first round, runs at 31 fps by day and 28 by night at the step
before last. The page stepped down only under 28 fps, so it stopped there; `build` 5 has it step down under 29. With hardly
any pixels it reaches only 35 at full quality, so there is little left to win on it by drawing fewer.
