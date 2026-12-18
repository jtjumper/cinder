import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Pause, Volume2, VolumeX } from "lucide-react";
import { advance, createGame, deathLine, step, RIGHT, DOWN, LEFT, type GameState } from "@/game/engine";
import { draw, emptySprites, type Sprites } from "@/game/draw";
import { bindAudioLifecycle, playSfx, setMuted, unlockAudio } from "@/game/audio";
import type { ControlsProbe } from "@/game/controlsProbe";

type Mode = "menu" | "play" | "paused" | "dead" | "clear";

interface Hud {
  hp: number;
  max: number;
  score: number;
  eaten: number;
  quota: number;
  floor: number;
}

interface Best {
  score: number;
  floor: number;
}

const BEST_KEY = "cinder-best-v1";
const MUTE_KEY = "cinder-mute";
const EMPTY_HUD: Hud = { hp: 70, max: 100, score: 0, eaten: 0, quota: 8, floor: 1 };

const GAME_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Space",
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
]);

function readBest(): Best {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return { score: 0, floor: 0 };
    const parsed = JSON.parse(raw) as Partial<Best>;
    return { score: Number(parsed.score) || 0, floor: Number(parsed.floor) || 0 };
  } catch {
    return { score: 0, floor: 0 };
  }
}

function writeBest(score: number, floor: number): Best {
  const prev = readBest();
  const next = { score: Math.max(prev.score, score), floor: Math.max(prev.floor, floor) };
  localStorage.setItem(BEST_KEY, JSON.stringify(next));
  return next;
}

function hudFrom(sim: GameState): Hud {
  return {
    hp: Math.ceil(sim.player.hp),
    max: sim.player.maxHp,
    score: sim.score,
    eaten: sim.eaten,
    quota: sim.quota,
    floor: sim.floor,
  };
}

function facingYaw(facing: number) {
  if (facing === RIGHT) return 0;
  if (facing === DOWN) return Math.PI / 2;
  if (facing === LEFT) return Math.PI;
  return -Math.PI / 2;
}

export function CinderGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<GameState | null>(null);
  const spritesRef = useRef<Sprites>(emptySprites());
  const keysRef = useRef(new Set<string>());
  const probeRef = useRef<Set<string> | null>(null);
  const touchRef = useRef(new Set<string>());
  const modeRef = useRef<Mode>("menu");
  const hudRef = useRef<Hud>(EMPTY_HUD);
  const reduceRef = useRef(false);
  const [mode, setMode] = useState<Mode>("menu");
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [best, setBest] = useState<Best | null>(null);
  const [muted, setMutedState] = useState(false);
  const [heroOk, setHeroOk] = useState(true);
  const [death, setDeath] = useState("The basement won.");
  const [bonus, setBonus] = useState(0);

  function applyMode(next: Mode) {
    modeRef.current = next;
    setMode(next);
  }

  function applyHud(sim: GameState) {
    const next = hudFrom(sim);
    hudRef.current = next;
    setHud(next);
  }

  function begin() {
    unlockAudio();
    const seed = (Math.random() * 0x7fffffff) | 0;
    const sim = createGame(seed);
    simRef.current = sim;
    applyHud(sim);
    applyMode("play");
  }

  function deeper() {
    const sim = simRef.current;
    if (!sim) return;
    advance(sim);
    applyHud(sim);
    applyMode("play");
  }

  function toggleMute() {
    const next = !muted;
    setMutedState(next);
    setMuted(next);
    localStorage.setItem(MUTE_KEY, next ? "1" : "0");
    unlockAudio();
  }

  useEffect(() => {
    setBest(readBest());
    const storedMute = localStorage.getItem(MUTE_KEY) === "1";
    setMutedState(storedMute);
    setMuted(storedMute);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    reduceRef.current = reduce.matches;
    const onReduce = () => {
      reduceRef.current = reduce.matches;
    };
    reduce.addEventListener("change", onReduce);
    const unbindAudio = bindAudioLifecycle();

    const names = ["cat", "heckler", "potato", "spider", "sun", "cement", "rebar", "hatch"] as const;
    for (const name of names) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        spritesRef.current = { ...spritesRef.current, [name]: img };
      };
      img.src = `/sprites/${name}.png`;
    }

    const readInput = () => {
      const keys = probeRef.current ?? keysRef.current;
      let x = 0;
      let y = 0;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) x -= 1;
      if (keys.has("KeyD") || keys.has("ArrowRight")) x += 1;
      if (keys.has("KeyW") || keys.has("ArrowUp")) y -= 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) y += 1;
      if (!probeRef.current) {
        if (touchRef.current.has("left")) x -= 1;
        if (touchRef.current.has("right")) x += 1;
        if (touchRef.current.has("up")) y -= 1;
        if (touchRef.current.has("down")) y += 1;
      }
      return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) };
    };

    const sync = (sim: GameState) => {
      if (sim.status === "dead" && modeRef.current === "play") {
        setBest(writeBest(sim.score, sim.floor));
        setDeath(deathLine(sim.death));
        applyMode("dead");
      } else if (sim.status === "clear" && modeRef.current === "play") {
        setBest(writeBest(sim.score, sim.floor));
        setBonus(sim.floorBonus);
        applyMode("clear");
      }
      const next = hudFrom(sim);
      const prev = hudRef.current;
      if (
        prev.hp !== next.hp ||
        prev.score !== next.score ||
        prev.eaten !== next.eaten ||
        prev.quota !== next.quota ||
        prev.floor !== next.floor
      ) {
        hudRef.current = next;
        setHud(next);
      }
    };

    const probe: ControlsProbe = {
      getYaw: () => facingYaw(simRef.current?.player.facing ?? DOWN),
      getSpeed: () => {
        const player = simRef.current?.player;
        if (!player) return 0;
        return Math.hypot(player.vx, player.vy);
      },
      getX: () => simRef.current?.player.x ?? 0,
      getY: () => simRef.current?.player.y ?? 0,
      setKeys: (codes) => {
        probeRef.current = new Set(codes);
      },
      setSteer: () => {},
    };
    window.__controlsTest = probe;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Escape") {
        if (modeRef.current === "play") applyMode("paused");
        else if (modeRef.current === "paused") applyMode("play");
      }
      if (modeRef.current === "play" && GAME_KEYS.has(event.code)) event.preventDefault();
      keysRef.current.add(event.code);
      unlockAudio();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      keysRef.current.delete(event.code);
    };
    const clearKeys = () => keysRef.current.clear();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearKeys);

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const stepDt = 1 / 60;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const frameDt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW < 2 || cssH < 2) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const bw = Math.round(cssW * dpr);
      const bh = Math.round(cssH * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      const sim = simRef.current;
      if (sim && modeRef.current === "play") {
        if (sim.hitStop > 0) sim.hitStop = Math.max(0, sim.hitStop - frameDt);
        else {
          acc += frameDt;
          const input = readInput();
          let count = 0;
          while (acc >= stepDt && count < 5) {
            step(sim, input, stepDt);
            for (const name of sim.events) playSfx(name);
            sync(sim);
            acc -= stepDt;
            count += 1;
          }
          if (acc > stepDt) acc = 0;
        }
      }
      const narrow = window.innerWidth < 820;
      draw(
        ctx,
        cssW,
        cssH,
        dpr,
        sim,
        spritesRef.current,
        now / 1000,
        frameDt,
        {
          top: narrow ? 104 : 78,
          bottom: modeRef.current === "play" && narrow ? 196 : 20,
          left: 12,
          right: 12,
        },
        reduceRef.current,
        modeRef.current,
      );
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearKeys);
      reduce.removeEventListener("change", onReduce);
      unbindAudio();
      if (window.__controlsTest === probe) delete window.__controlsTest;
    };
    // Mount-only loop. Setters are stable; mode lives in refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function hold(dir: string, down: boolean) {
    if (down) touchRef.current.add(dir);
    else touchRef.current.delete(dir);
  }

  const quotaPct = Math.min(100, (hud.eaten / Math.max(1, hud.quota)) * 100);
  const open = hud.eaten >= hud.quota;

  return (
    <main className="game-root">
      <canvas ref={canvasRef} aria-hidden="true" />
      {(mode === "play" || mode === "paused") && (
        <header className="hud">
          <div className="hud-row">
            <div className="meters">
              <div
                className="meter"
                role="meter"
                aria-label="Health"
                aria-valuemin={0}
                aria-valuemax={hud.max}
                aria-valuenow={hud.hp}
              >
                <span style={{ width: `${(hud.hp / hud.max) * 100}%` }} />
              </div>
              <div className={open ? "meter quota is-open" : "meter quota"}>
                <span style={{ width: `${quotaPct}%` }} />
              </div>
            </div>
            <button type="button" className="icon-btn" aria-label={muted ? "Unmute" : "Mute"} onClick={toggleMute}>
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            {mode === "play" && (
              <button type="button" className="icon-btn" aria-label="Pause" onClick={() => applyMode("paused")}>
                <Pause size={18} />
              </button>
            )}
          </div>
          <div className="hud-stats">
            <span>
              Floor {hud.floor} <em>{hud.hp} hp</em>
            </span>
            <span>{open ? "Hatch open" : `Cement ${hud.eaten}/${hud.quota}`}</span>
            <span>{hud.score}</span>
          </div>
          {hud.floor === 1 && hud.eaten === 0 && (
            <p className="hint">Shove into pale cement. Dark rebar will not chew.</p>
          )}
        </header>
      )}
      {mode === "play" && (
        <div className="dpad">
          <Pad dir="up" label="Up" onHold={hold}>
            <ChevronUp size={22} />
          </Pad>
          <Pad dir="left" label="Left" onHold={hold}>
            <ChevronLeft size={22} />
          </Pad>
          <Pad dir="down" label="Down" onHold={hold}>
            <ChevronDown size={22} />
          </Pad>
          <Pad dir="right" label="Right" onHold={hold}>
            <ChevronRight size={22} />
          </Pad>
        </div>
      )}
      {mode === "menu" && (
        <section className="menu">
          <div className="hero-pane">
            {heroOk && (
              <img
                src="/art/hero.jpg"
                alt="Orange cat chewing a cement wall, with rebar, sunlight, a potato, a spider, and a heckler"
                onError={() => setHeroOk(false)}
              />
            )}
          </div>
          <div className="menu-card">
            <p className="kicker">Basement appetite</p>
            <h1>CINDER</h1>
            <p>
              An orange cat who gets health by eating cement. Some walls are rebar. Those do not care about
              your teeth.
            </p>
            <div className="menu-actions">
              <button type="button" className="btn btn-primary" onClick={begin}>
                Start
              </button>
              {best && (best.score > 0 || best.floor > 0) && (
                <p className="best">
                  Best {best.score} · floor {best.floor}
                </p>
              )}
            </div>
            <ul className="roster">
              <Legend name="heckler" cols={2} title="Hecklers" text="Jeers that sting and slow you." />
              <Legend name="sun" cols={2} title="Sunlight" text="Shafts and drifting pools cook you." />
              <Legend name="potato" cols={2} title="Potatoes" text="They bounce harder than you do." />
              <Legend name="spider" cols={2} title="Spiders" text="They run the walls, then lunge." />
            </ul>
            <p className="help">
              <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrows. Hold into pale cement to chew. A
              one-tile hole fits a cat. Potatoes and sunlight do not. Eat the quota, then take the hatch.
            </p>
          </div>
        </section>
      )}
      {mode === "paused" && (
        <div className="overlay">
          <div className="card">
            <p className="kicker">Paused</p>
            <h2>Still hungry.</h2>
            <button type="button" className="btn btn-primary" onClick={() => applyMode("play")}>
              Keep chewing
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                simRef.current = null;
                applyMode("menu");
              }}
            >
              Menu
            </button>
          </div>
        </div>
      )}
      {mode === "dead" && (
        <div className="overlay">
          <div className="card">
            <p className="kicker">Out of health</p>
            <h2>{death}</h2>
            <p>
              Floor {hud.floor} · score {hud.score}. Cement was the only meal that put you back together.
            </p>
            <button type="button" className="btn btn-primary" onClick={begin}>
              Try again
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                simRef.current = null;
                applyMode("menu");
              }}
            >
              Menu
            </button>
          </div>
        </div>
      )}
      {mode === "clear" && (
        <div className="overlay">
          <div className="card">
            <p className="kicker">Hatch</p>
            <h2>Floor {hud.floor} gives.</h2>
            <p>
              Bonus +{bonus}. Health carries. The next basement does not.
            </p>
            <button type="button" className="btn btn-primary" onClick={deeper}>
              Go deeper
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function Legend({ name, cols, title, text }: { name: string; cols: number; title: string; text: string }) {
  const size = `${cols * 100}% ${cols * 100}%`;
  return (
    <li>
      <span
        className="sprite-icon"
        style={{ backgroundImage: `url(/sprites/${name}.png)`, backgroundSize: size }}
        aria-hidden="true"
      />
      <span>
        <strong>{title}</strong>
        {text}
      </span>
    </li>
  );
}

function Pad({
  dir,
  label,
  onHold,
  children,
}: {
  dir: string;
  label: string;
  onHold: (dir: string, down: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`pad pad-${dir}`}
      aria-label={label}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        event.preventDefault();
        unlockAudio();
        onHold(dir, true);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerUp={() => onHold(dir, false)}
      onPointerCancel={() => onHold(dir, false)}
      onLostPointerCapture={() => onHold(dir, false)}
    >
      {children}
    </button>
  );
}
