# Rhythm Beat Rush

Hold to dash, release to jump rhythm game.

## How to play

Open `index.html` in a browser. Hold anywhere (or hold Space) to dash through the beat gates, release to jump the barriers. Hit the gates on the beat for Perfect / Good timing, build your combo, and spend the coins you earn on dash upgrades in the shop.

## Also live on the Arcade

https://workinmanstrokes.github.io/test-builds/rhythm-beat-rush/

## CrazyGames build

`node tools/build-crazygames.mjs` writes `out/rhythm-beat-rush-crazygames.zip` (index.html at the root, no service worker or manifest) for upload at developer.crazygames.com.
`portal.js` talks to the CrazyGames SDK v3 only in that build (or with `?portal=crazygames`); everywhere else it does nothing and the game shows no ads.
The only ad is opt-in: "CONTINUE (AD)" on the RUN OVER screen continues the run once with one heart (coins and best still count once). If the SDK is blocked the offer never appears.

Test: `PW_PATH=<path to playwright-core> CHROME=<path to Chrome or Edge> node tests/portal-check.cjs` (stubbed SDK: no SDK, ad finishes, ad errors).

The game loads its two fonts from Google Fonts; with no connection it falls back to system fonts.
