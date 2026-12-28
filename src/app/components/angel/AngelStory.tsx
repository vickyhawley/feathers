'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { formatAge, formatCount } from '@/lib/children/format';
import { countByRelease, releaseLabel } from '@/lib/children/releases';
import type { Child } from '@/lib/children/types';
import { useChildren } from '@/lib/children/useChildren';
import ChildPanel from './ChildPanel';
import NameSearch from './NameSearch';
import { createAngelScene, type AngelScene } from './scene';
import styles from './angel.module.css';

const PAN_KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-160, 0],
  ArrowRight: [160, 0],
  ArrowUp: [0, -160],
  ArrowDown: [0, 160],
};

export default function AngelStory() {
  const { state, retry } = useChildren();
  if (state.status === 'ready') return <Angel names={state.children} />;
  return (
    <main className={styles.message}>
      <h1>The angel</h1>
      {state.status === 'loading' ? (
        <p role="status">Gathering the names</p>
      ) : (
        <div role="alert">
          <p>The names could not be loaded. Check your connection and try again.</p>
          <button type="button" className={styles.primary} onClick={retry}>Try again</button>
        </div>
      )}
    </main>
  );
}

function Angel({ names }: { names: Child[] }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLCanvasElement>(null);
  const storyRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef<HTMLParagraphElement>(null);
  const [scene, setScene] = useState<AngelScene | null>(null);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [exploring, setExploring] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);

  const releases = useMemo(() => countByRelease(names.map((child) => child.release)), [names]);
  const total = names.length;
  const firstChild = names[0];

  const choose = useCallback(
    (index: number | null) => {
      setSelected(index);
      scene?.select(index);
    },
    [scene],
  );
  const chooseRef = useRef(choose);
  useEffect(() => {
    chooseRef.current = choose;
  }, [choose]);

  useEffect(() => {
    const host = hostRef.current;
    const labelCanvas = labelsRef.current;
    if (!host || !labelCanvas) return;
    let cancelled = false;
    let created: AngelScene | null = null;

    async function start(sceneHost: HTMLElement, sceneLabels: HTMLCanvasElement) {
      try {
        await document.fonts.ready;
        if (cancelled) return;
        const nextScene = await createAngelScene({
          host: sceneHost,
          labelCanvas: sceneLabels,
          children: names,
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          onPick: (index) => chooseRef.current(index),
        });
        if (cancelled) return nextScene.destroy();
        created = nextScene;
        setScene(nextScene);
      } catch (error) {
        console.error('Could not start the angel scene', error);
        if (!cancelled) setSceneFailed(true);
      }
    }
    void start(host, labelCanvas);
    return () => {
      cancelled = true;
      created?.destroy();
      setScene(null);
    };
  }, [names]);

  // Scroll position drives the story: one feather, then each release, then the ending.
  useEffect(() => {
    const story = storyRef.current;
    if (!scene || !story || exploring) return;
    gsap.registerPlugin(ScrollTrigger);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stops = [1, ...releases.map((release) => release.cumulative), total];
    const current = { chapter: 0 };

    const render = () => {
      const chapter = Math.min(stops.length - 1, Math.max(0, current.chapter));
      const from = Math.floor(chapter);
      const to = Math.min(stops.length - 1, from + 1);
      const within = chapter - from;
      const eased = within * within * (3 - 2 * within);
      // Square-root steps make the wings widen steadily, since area follows the count.
      const root = Math.sqrt(stops[from]) + (Math.sqrt(stops[to]) - Math.sqrt(stops[from])) * eased;
      const shown = root * root;
      scene.setStory(shown, from === 0 ? 1 - eased : 0);
      if (counterRef.current) {
        const count = Math.round(shown);
        counterRef.current.textContent = `${formatCount(count)} ${count === 1 ? 'child' : 'children'}`;
      }
    };

    const chapterAt = (progress: number) => {
      const chapter = progress * (stops.length - 1);
      return reducedMotion ? Math.round(chapter) : chapter;
    };
    const trigger = ScrollTrigger.create({
      trigger: story,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        gsap.to(current, {
          chapter: chapterAt(self.progress),
          duration: reducedMotion ? 0 : 0.9,
          ease: 'power2.out',
          overwrite: true,
          onUpdate: render,
        });
      },
    });
    current.chapter = chapterAt(trigger.progress);
    render();
    return () => {
      gsap.killTweensOf(current);
      trigger.kill();
    };
  }, [scene, exploring, releases, total]);

  useEffect(() => {
    if (!scene) return;
    scene.setExploring(exploring);
    document.documentElement.classList.toggle('scroll-locked', exploring);
    return () => document.documentElement.classList.remove('scroll-locked');
  }, [scene, exploring]);

  useEffect(() => {
    if (!scene || !exploring) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') return choose(null);
      if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey) return;
      const pan = PAN_KEYS[event.key];
      if (pan) {
        event.preventDefault();
        scene.panBy(...pan);
      } else if (event.key === '+' || event.key === '=') scene.zoomBy(1.7);
      else if (event.key === '-') scene.zoomBy(1 / 1.7);
      else if (event.key === '0') scene.showAll();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [scene, exploring, choose]);

  const leaveExplore = () => {
    setSelected(null);
    setExploring(false);
  };

  return (
    <main className={styles.root}>
      <h1 className="visually-hidden">The angel: a feather for every child</h1>

      <div className={exploring ? styles.stageExploring : styles.stage}>
        <div
          ref={hostRef}
          className={styles.canvasHost}
          role="img"
          aria-label={`An angel with ${formatCount(total)} feathers, each carrying a child's name. The same names are on the list page.`}
        />
        <canvas ref={labelsRef} className={styles.labels} aria-hidden />
      </div>

      <header className={styles.bar}>
        <Link href="/">Feathers</Link>
        {!exploring && <p ref={counterRef} className={styles.counter} aria-hidden />}
        <nav>
          <Link href="/names">Read the list</Link>
          {scene && (
            <button type="button" onClick={exploring ? leaveExplore : () => setExploring(true)}>
              {exploring ? 'Back to the story' : 'Explore the wings'}
            </button>
          )}
        </nav>
      </header>

      {sceneFailed && (
        <p className={styles.sceneError} role="alert">
          This browser could not draw the angel. Every name is on <Link href="/names">the list</Link>.
        </p>
      )}

      <div ref={storyRef} className={styles.story} inert={exploring} data-hidden={exploring}>
        <section className={styles.chapter}>
          <div className={styles.captionArea}><div className={styles.caption}>
            <h2>One feather, one child</h2>
            <p>
              {firstChild.englishName}, {formatAge(firstChild.age).toLowerCase()}. Scroll, and a
              feather will fall for every child whose name has been published since.
            </p>
          </div></div>
        </section>
        {releases.map(({ release, added, cumulative }, position) => (
          <section key={release} className={styles.chapter}>
            <div className={styles.captionArea}><div className={styles.caption}>
              <h2>{releaseLabel(release)}</h2>
              <p>
                {position === 0
                  ? `The first list. ${formatCount(added)} of these children were on it.`
                  : `${formatCount(added)} more children are named. There are now ${formatCount(cumulative)}.`}
              </p>
            </div></div>
          </section>
        ))}
        <section className={styles.chapter}>
          <div className={styles.captionArea}><div className={styles.caption}>
            <h2>{formatCount(total)} children</h2>
            <p>
              The list is not complete. It leaves out children still missing under the rubble,
              and those nobody has been able to identify.
            </p>
            <button
              type="button"
              className={styles.primary}
              disabled={!scene}
              onClick={() => setExploring(true)}
            >
              Explore the wings
            </button>
          </div></div>
        </section>
      </div>

      {exploring && scene && (
        <>
          <NameSearch names={names} onChoose={choose} />
          <div className={styles.zoom} role="group" aria-label="Zoom">
            <button type="button" aria-label="Zoom in" onClick={() => scene.zoomBy(1.7)}>+</button>
            <button type="button" aria-label="Zoom out" onClick={() => scene.zoomBy(1 / 1.7)}>−</button>
            <button type="button" onClick={scene.showAll}>Whole angel</button>
          </div>
          {selected === null ? (
            <p className={styles.hint}>Zoom in to read the names. Choose a feather to see who it is for.</p>
          ) : (
            <ChildPanel child={names[selected]} onClose={() => choose(null)} />
          )}
        </>
      )}
    </main>
  );
}
