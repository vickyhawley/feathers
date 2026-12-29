/** How she carries what she sees. Every value runs 0 to 1 unless noted. */
export type Feeling = {
  /** Weight she carries while walking: bowed, slow-armed, tearful. */
  grief: number;
  /** Builds list by list: she leans in, her brow lowers, her fists close. */
  anger: number;
  /** Her face in her hand, the other arm holding herself. */
  weep: number;
  /** Down on the land, reaching for it. */
  kneel: number;
  /** Rigid, fists shut. */
  fists: number;
  /** Arms flung open, crying out at the sky. */
  cry: number;
  /** Where she turns when she stops, in radians. Positive is the way she is walking. */
  toward: number;
  /** 1 while no caption is showing, so the scene can use its space. */
  uncaptioned: number;
};

export const CALM: Feeling = { grief: 0, anger: 0, weep: 0, kneel: 0, fists: 0, cry: 0, toward: 0, uncaptioned: 0 };

type Act = 'none' | 'catch' | 'weep' | 'kneel' | 'fists' | 'cry';
/** What she does on the way to each list. Grief comes first; anger carries her to Westminster. */
const ACTS: Act[] = ['none', 'catch', 'weep', 'fists', 'kneel', 'catch', 'cry', 'weep', 'catch', 'kneel', 'fists'];

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const between = (value: number, start: number, end: number) => {
  const amount = clamp((value - start) / (end - start));
  return amount * amount * (3 - 2 * amount);
};

export const catchesIn = (chapter: number, lists: number) => chapter < lists && ACTS[chapter] === 'catch';

/**
 * Her feelings `within` a chapter, and how much of that chapter's walk is done.
 * She stops for each act, so the walk pauses around it. `still` holds one pose for reduced motion.
 */
export function feelAt(chapter: number, within: number, lists: number, still: boolean) {
  const along = clamp((chapter + within) / Math.max(1, lists));
  const act: Act = chapter < lists ? (ACTS[chapter] ?? 'weep') : 'none';
  // Leaving the ground, she lets go of the grief but keeps going.
  const grounded = chapter < lists ? 1 : 1 - between(within, 0, 0.2);
  const started = chapter === 0 ? between(within, 0.4, 1) : 1;
  const held = still ? 1 : between(within, 0.2, 0.36) * (1 - between(within, 0.72, 0.86));
  const doing = (name: Act) => (act === name ? held : 0);
  const feeling: Feeling = {
    grief: (0.55 - along * 0.2) * grounded * started,
    anger: along * 0.7 * grounded * started,
    weep: doing('weep'),
    kneel: doing('kneel'),
    fists: doing('fists'),
    cry: doing('cry'),
    toward: act === 'none' || act === 'catch' ? 0 : held * (chapter % 2 === 0 ? -0.6 : 0.75),
    uncaptioned: chapter > 0 && chapter < lists && !still ? between(within, 0.16, 0.36) * (1 - between(within, 0.7, 0.94)) : 0,
  };
  const walked = act === 'none' ? between(within, 0, 1) : (between(within, 0, 0.22) + between(within, 0.84, 1)) / 2;
  return { feeling, walked };
}
