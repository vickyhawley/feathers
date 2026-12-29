# Angel of Gaza

A memorial for the children killed in Gaza since 7 October 2023. Every child on the
published list has one feather.

| Route | What it is |
|---|---|
| `/` | Introduction |
| `/angel` | Scroll story: the angel's wings grow with each list release. Then zoom, search and open any feather. |
| `/write` | Finds a visitor's UK MP by postcode and drafts an email they send themselves |
| `/names.csv` | The list as a spreadsheet, to attach or share |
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

## News under the story

`src/lib/news.ts` holds links to reporting about children in each town she passes. To add one, open the report,
check it is about children in that place in this war, and add an entry with a short summary in our own words.
Town names come from `gazaMap.ts`, so a misspelt or missing town fails the type check.

## Writing to an MP

`src/lib/mp.ts` calls Parliament's public Members API from the visitor's browser. The site never sees or
stores the postcode, name or address, and never sends email: a `mailto:` link opens the visitor's own app.
The links in the email use whatever address the site is served from, so they only work once it is deployed.

## How the angel works

- Her wings are modelled on the Winged Victory of Samothrace. Her olive crown and tatreez embroidery are Palestinian; her armour belongs to no one place.
- `scripts/build-angel-model.mjs` sculpts her in code and writes `public/models/angel.glb` (`npm run build:angel`). An artist's model can replace that file if it keeps the same bone names, material names and resting pose. Her eyes, brows, tears and crown are added in `face.ts`.
- `figure.ts` poses her skeleton each frame with Three.js. While a foot is on the ground it moves back exactly as far as she moves forward, so it never slides. `rig.ts` holds the limb maths.
- `cloth.ts` simulates her skirt and `hair.ts` her hair. The skirt is always kept outside both legs, even when the story jumps.
- `feelings.ts` decides what she does on the way to each list: catches a feather and holds it, hides her face, kneels, clenches her fists or cries out. She looks at the ground each feather leaves. These places are scattered evenly and are not where children were killed; the lists do not say.
- `westminster.ts` builds the Palace of Westminster and the Commons chamber. It is a simplified likeness, enlarged to seat all 650 MPs. The figures are not real people. Feathers are shared out evenly, about 34 to each, and drift down onto heads, shoulders, arms and laps.
- Four canvases are stacked: Westminster, wings and feathers (PixiJS), the angel, then names. She moves behind the wings once she turns away from us.
- `wingFlex.ts` bends the wings on the graphics card. `bendPoint` repeats that sum in TypeScript for the limbs and names: change both together.
- `wingLayout.ts` builds complete wings for the first feather, each list release and a few sizes between. Feathers glide between them.
- Every list release adds a layer of feathers: three for the first list, thirteen by the eleventh.
- `gazaMap.ts` draws the land she walks across, north to south, seen from the sea. The outline is geoBoundaries (PSE ADM1, CC BY 4.0, credited in `SourceNote.tsx`), simplified to within 100 metres and checked against OpenStreetMap. Towns are single points at their centres. **The route is symbolic**: the data has no place of death.
- The first feather starts in her arms while she weeps. The rest rise from evenly scattered points on the land, not from real locations.
- `artwork.ts` draws the feather and the limbs that join the wings to her back. She fades as you zoom in, so she never covers a name.
- `scene.ts` draws them with PixiJS, handles the camera, and draws names on a 2D canvas above.
- `AngelStory.tsx` connects scrolling (GSAP) and the controls.
