# Feathers

A memorial for the children killed in Gaza since 7 October 2023. Every child on the
published list has one feather.

| Route | What it is |
|---|---|
| `/` | Introduction |
| `/angel` | Scroll story: the angel's wings grow with each list release. Then zoom, search and open any feather. |
| `/names` | The same names as a plain list, with no animation |

## Run it

```bash
npm install
npm run dev
npm run typecheck
npm run build
```

## Data

Names come from the [Tech for Palestine](https://data.techforpalestine.org/docs/killed-in-gaza/)
v3 dataset. `src/lib/children/load.ts` filters it to ages 0 to 17 on the server, and
`/api/children` is refreshed daily.

- The `update` field is the list release where a name **first appeared**. It is not a date of death.
- Names since removed from the list are not counted, so early releases show fewer children than they first did.
- The list covers Gaza only, and its publishers call it an undercount.
- **When a new release comes out**, add its date to `src/lib/children/releases.ts`. Until then the
  story calls it "List update 12".

## How the angel works

- `wingLayout.ts` gives each child a fixed place, ordered so that any number of feathers forms complete wings.
- `scene.ts` draws them with PixiJS, handles the camera, and draws names on a 2D canvas above.
- `AngelStory.tsx` connects scrolling (GSAP) and the controls.
