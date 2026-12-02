import type { PublicSpotifyPlayer } from "@liam-frost/shared";
import { useCallback, useEffect, useRef, useState, type FocusEvent } from "react";

import { onPlayerCommand, setNowPlaying, type PlayRequest } from "../data/playerBus";
import { observeAudioPlayback, observeSpotifyEmbed } from "../data/audio-visualization";
import { useSpotifyPlayer } from "../data/useSpotifyPlayer";
import { track as trackEvent } from "../lib/analytics";
import { SpotifyCard } from "./spotify-card";

/** Previews that fail to load are skipped; after this many in a row, playback stops. */
const MAX_FAILED_IN_A_ROW = 3;
/** "Previous" restarts the current track once it has played this long. */
const RESTART_AFTER_SECONDS = 3;

function playOrder(count: number, shuffle: boolean, avoidFirst?: number) {
  const order = Array.from({ length: count }, (_, i) => i);
  if (!shuffle) return order;
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  // A new round should not start with the track that just ended.
  if (count > 1 && order[0] === avoidFirst) [order[0], order[1]] = [order[1], order[0]];
  return order;
}

export default function SpotifyDock() {
  const player = useSpotifyPlayer();
  if (!player) return null;
  if (player.mode !== "embed") return <Dock player={player} />;
  const src = embedSrc(player.embedUrl);
  return src ? <EmbedDock player={player} src={src} /> : null;
}

/** https://open.spotify.com/{type}/{id} → Spotify's embedded player for it; null for anything else. */
function embedSrc(link: string) {
  const match =
    /^https:\/\/open\.spotify\.com(\/(?:playlist|album|track|artist)\/[A-Za-z0-9]+)$/.exec(link);
  return match ? `https://open.spotify.com/embed${match[1]}?utm_source=generator` : null;
}

/**
 * Spotify's embedded player, a plain iframe (a signed-in visitor gets full tracks), stays mounted while
 * collapsed so music keeps going. Its own messages tell the side navigator whether it is playing.
 */
function EmbedDock({ player, src }: { player: PublicSpotifyPlayer; src: string }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const [hasAutoCollapsed, setHasAutoCollapsed] = useState(false);
  // A song chosen on the page replaces the configured link. Spotify's iframe cannot be started from the
  // page, so the visitor presses play in it.
  const [shown, setShown] = useState(src);
  const [embedReady, setEmbedReady] = useState(false);
  const [embedLoaded, setEmbedLoaded] = useState(false);
  const dismissed = useRef(false);
  const autoShown = useRef(false);
  useEffect(() => {
    try {
      autoShown.current = sessionStorage.getItem("lf.spotify.auto-shown") === "1";
    } catch {
      /* Session storage may be disabled. */
    }
  }, []);
  useEffect(() => {
    if (embedReady) return;
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection;
    if (connection?.saveData || ["slow-2g", "2g"].includes(connection?.effectiveType ?? "")) return;
    let idle = 0;
    let timer = 0;
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (window.requestIdleCallback)
          idle = window.requestIdleCallback(() => setEmbedReady(true), { timeout: 3000 });
        else setEmbedReady(true);
      }, 2500);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      clearTimeout(timer);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, [embedReady]);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => observeSpotifyEmbed(() => frame.current), []);

  useEffect(
    () =>
      onPlayerCommand((command) => {
        const link =
          command.type === "play"
            ? command.track.spotifyUrl
            : command.type === "queue"
              ? (command.spotifyUrl ?? command.tracks[0]?.spotifyUrl ?? null)
              : null;
        const chosen = link ? embedSrc(link) : null;
        if (!chosen) return;
        // Spotify's player only shows the song; counted as a play once it is loaded for the visitor.
        const first =
          command.type === "play"
            ? command.track
            : command.type === "queue"
              ? command.tracks[0]
              : null;
        if (first)
          trackEvent("music_play", {
            contentId: first.id,
            target: "spotify",
            detail: command.type === "play" ? "button" : "all"
          });
        setEmbedReady(true);
        if (chosen !== shown) setEmbedLoaded(false);
        dismissed.current = false;
        setShown(chosen);
        setIsExpanded(true);
        setHasAutoCollapsed(true);
      }),
    [shown]
  );

  useEffect(() => {
    const delay = player.autoCollapseSeconds;
    if (!delay || hasAutoCollapsed || isHovering || !isExpanded || !embedLoaded) return;
    const timer = window.setTimeout(() => {
      setIsExpanded(false);
      setHasAutoCollapsed(true);
    }, delay * 1000);
    return () => window.clearTimeout(timer);
  }, [player.autoCollapseSeconds, hasAutoCollapsed, isExpanded, isHovering, embedLoaded]);

  const collapse = () => {
    dismissed.current = true;
    autoShown.current = true;
    try {
      sessionStorage.setItem("lf.spotify.auto-shown", "1");
    } catch {
      /* Storage can be blocked. */
    }
    setHasAutoCollapsed(true);
    setIsExpanded(false);
  };

  return (
    <aside
      className={`spotifyDock isEmbed ${isExpanded ? "isExpanded" : "isCollapsed"}`}
      aria-label="Spotify player"
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
    >
      <div
        className={`spotifyDockPanel ${!embedLoaded ? "spotifyEmbedPending" : ""}`}
        aria-busy={!embedLoaded}
      >
        {embedReady ? (
          <iframe
            ref={frame}
            title="Spotify"
            src={shown}
            width="100%"
            height="152"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="eager"
            onLoad={() => {
              setEmbedLoaded(true);
              if (!dismissed.current && !hasAutoCollapsed && !autoShown.current) {
                autoShown.current = true;
                try {
                  sessionStorage.setItem("lf.spotify.auto-shown", "1");
                } catch {
                  /* Session storage may be disabled. */
                }
                setIsExpanded(true);
              }
            }}
          />
        ) : null}
        {!embedLoaded && (
          <button
            type="button"
            className="spotifyLoadEmbed"
            onClick={() => setEmbedReady(true)}
            aria-label="Load Spotify player"
          >
            <SpotifyLogo />
            <span>Spotify</span>
          </button>
        )}
      </div>

      <button
        className="spotifyDockClose"
        type="button"
        aria-label="Hide Spotify player"
        onClick={collapse}
      >
        <CloseIcon />
      </button>

      <button
        className="spotifyDockButton"
        type="button"
        aria-label="Show Spotify player"
        onClick={() => {
          dismissed.current = false;
          setEmbedReady(true);
          setIsExpanded(true);
        }}
      >
        <SpotifyLogo />
      </button>
    </aside>
  );
}

function Dock({ player }: { player: PublicSpotifyPlayer }) {
  const { shuffle } = player;
  // Songs played from the page join the list after the current one.
  const [tracks, setTracks] = useState(player.tracks);
  const [order, setOrder] = useState(() => playOrder(tracks.length, shuffle));
  const [position, setPosition] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isHovering, setIsHovering] = useState(false);
  const [hasAutoCollapsed, setHasAutoCollapsed] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tapRef = useRef<ReturnType<typeof observeAudioPlayback> | null>(null);
  const failuresRef = useRef(0);

  const track = tracks[order[position]] ?? tracks[0];

  const next = useCallback(() => {
    if (position + 1 < order.length) {
      setPosition(position + 1);
    } else {
      // Loop: start another round (reshuffled when shuffling).
      setOrder(playOrder(tracks.length, shuffle, order[position]));
      setPosition(0);
    }
  }, [order, position, shuffle, tracks.length]);

  const previous = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > RESTART_AFTER_SECONDS) {
      audio.currentTime = 0;
      return;
    }
    setPosition((position - 1 + order.length) % order.length);
  }, [order.length, position]);

  /** Plays a song chosen on the page: jump to it, or queue it right after the current song. */
  const playRequested = (request: PlayRequest) => {
    if (!request.previewUrl) return;
    const index = tracks.findIndex((candidate) => candidate.id === request.id);
    if (index >= 0) {
      setPosition(order.indexOf(index));
    } else {
      setTracks([...tracks, request]);
      setOrder([...order.slice(0, position + 1), tracks.length, ...order.slice(position + 1)]);
      setPosition(position + 1);
    }
    // Started now, inside the click that asked for it, so browsers allow the audio.
    const audio = ensureAudio();
    failuresRef.current = 0;
    audio.src = request.previewUrl;
    audio.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "NotAllowedError") setIsPlaying(false);
    });
    setIsPlaying(true);
    setIsExpanded(true);
  };

  /** Replaces the list with the given songs and plays them in order from the first. */
  const queueRequested = (requested: PlayRequest[]) => {
    const playable = requested.filter((track) => track.previewUrl);
    if (!playable.length) return;
    setTracks(playable);
    setOrder(playable.map((_, index) => index));
    setPosition(0);
    const audio = ensureAudio();
    failuresRef.current = 0;
    audio.src = playable[0].previewUrl;
    audio.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "NotAllowedError") setIsPlaying(false);
    });
    setIsPlaying(true);
    setIsExpanded(true);
  };

  // Audio event handlers outlive renders; route them through a ref to the latest callbacks.
  const handlers = useRef({ next, previous, playRequested, queueRequested });
  handlers.current = { next, previous, playRequested, queueRequested };

  useEffect(
    () =>
      onPlayerCommand((command) => {
        if (command.type === "play") handlers.current.playRequested(command.track);
        else if (command.type === "queue") handlers.current.queueRequested(command.tracks);
        else audioRef.current?.pause();
      }),
    []
  );

  // Play buttons on the page show which song is playing.
  useEffect(() => setNowPlaying({ trackId: track.id, playing: isPlaying }), [track.id, isPlaying]);
  useEffect(() => () => setNowPlaying({ trackId: null, playing: false }), []);

  // One song repeats on its own; more advance on "ended".
  useEffect(() => {
    if (audioRef.current) audioRef.current.loop = tracks.length === 1;
  }, [tracks.length]);

  const ensureAudio = () => {
    if (audioRef.current) return audioRef.current;
    const audio = new Audio();
    audio.preload = "none";
    audio.volume = player.volume / 100;
    // With one track there is nothing to advance to; let the browser repeat it.
    audio.loop = tracks.length === 1;
    audio.addEventListener("ended", () => handlers.current.next());
    audio.addEventListener("playing", () => {
      failuresRef.current = 0;
    });
    audio.addEventListener("error", () => {
      failuresRef.current += 1;
      if (failuresRef.current >= MAX_FAILED_IN_A_ROW) setIsPlaying(false);
      else handlers.current.next();
    });
    // Keep state in sync with pauses from outside the card (headphones, OS media controls).
    audio.addEventListener("pause", () => {
      if (!audio.ended) setIsPlaying(false);
    });
    audio.addEventListener("play", () => setIsPlaying(true));
    audioRef.current = audio;
    tapRef.current = observeAudioPlayback(audio);
    return audio;
  };

  const play = (audio: HTMLAudioElement) => {
    if (audio.src !== track.previewUrl) audio.src = track.previewUrl;
    audio.play().catch((error: unknown) => {
      // Only the autoplay policy stops playback here. Interrupted plays (a newer src, pause()) are
      // expected, and broken previews are skipped by the "error" listener.
      if (error instanceof DOMException && error.name === "NotAllowedError") setIsPlaying(false);
    });
  };

  const togglePlay = () => {
    const audio = ensureAudio();
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      // Started inside the click handler so browsers count it as user-initiated playback.
      failuresRef.current = 0;
      play(audio);
      setIsPlaying(true);
    }
  };

  // Moving to another track while playing keeps playing.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !isPlaying || audio.src === track.previewUrl) return;
    play(audio);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a track change should restart playback
  }, [track.previewUrl]);

  useEffect(
    () => () => {
      audioRef.current?.pause();
      tapRef.current?.dispose();
      tapRef.current = null;
      if ("mediaSession" in navigator) {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.setActionHandler("nexttrack", null);
        navigator.mediaSession.setActionHandler("previoustrack", null);
      }
    },
    []
  );

  // Lock-screen and media-key controls.
  useEffect(() => {
    if (!("mediaSession" in navigator) || !audioRef.current) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      artwork: track.image ? [{ src: track.image }] : []
    });
    navigator.mediaSession.setActionHandler("nexttrack", () => handlers.current.next());
    navigator.mediaSession.setActionHandler("previoustrack", () => handlers.current.previous());
  }, [track, isPlaying]);

  useEffect(() => {
    const delay = player.autoCollapseSeconds;
    if (!delay || hasAutoCollapsed || isHovering || isPlaying || !isExpanded) return;
    const timer = window.setTimeout(() => {
      setIsExpanded(false);
      setHasAutoCollapsed(true);
    }, delay * 1000);
    return () => window.clearTimeout(timer);
  }, [player.autoCollapseSeconds, hasAutoCollapsed, isExpanded, isHovering, isPlaying]);

  const expand = () => {
    setIsHovering(true);
    setIsExpanded(true);
  };

  const collapse = () => {
    setIsHovering(false);
    setHasAutoCollapsed(true);
    setIsExpanded(false);
  };

  // Moving the pointer away keeps a playing card open; the close button always collapses (music continues).
  const collapseUnlessPlaying = () => {
    if (isPlaying) {
      setIsHovering(false);
      return;
    }
    collapse();
  };

  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
      return;
    }
    collapseUnlessPlaying();
  };

  const canSkip = tracks.length > 1;

  return (
    <aside
      className={`spotifyDock ${isExpanded ? "isExpanded" : "isCollapsed"} ${isPlaying ? "isPlaying" : ""}`}
      aria-label="Spotify player"
      onFocus={expand}
      onBlur={handleBlur}
      onMouseEnter={expand}
      onMouseLeave={collapseUnlessPlaying}
    >
      <div className="spotifyDockPanel">
        <SpotifyCard
          track={track}
          isPlaying={isPlaying}
          onTogglePlay={togglePlay}
          onPrevious={canSkip ? previous : undefined}
          onNext={canSkip ? next : undefined}
        />
      </div>

      <button
        className="spotifyDockClose"
        type="button"
        aria-label="Hide Spotify player"
        onClick={collapse}
      >
        <CloseIcon />
      </button>

      <button
        className="spotifyDockButton"
        type="button"
        aria-label={
          isPlaying ? `Show Spotify player (playing ${track.title})` : "Show Spotify player"
        }
        onClick={expand}
      >
        <SpotifyLogo />
      </button>
    </aside>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M4.2 4.2 8 8m0 0 3.8 3.8M8 8l3.8-3.8M8 8l-3.8 3.8" />
    </svg>
  );
}

function SpotifyLogo() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="31" fill="currentColor" />
      <path
        d="M46.8 27.7c-8.1-4.8-21.1-5.2-28.7-2.9a2.3 2.3 0 0 1-1.4-4.4c8.8-2.7 23.2-2.2 32.5 3.3a2.3 2.3 0 0 1-2.4 4Zm-2.7 7.1c-6.8-4.1-17.2-5.3-25.2-2.9a2 2 0 0 1-1.2-3.8c9.2-2.8 20.7-1.5 28.5 3.2a2 2 0 0 1-2.1 3.5Zm-2.4 6.8c-5.9-3.5-13.2-4.3-21.8-2.3a1.7 1.7 0 0 1-.8-3.3c9.5-2.2 17.6-1.3 24.4 2.7a1.7 1.7 0 0 1-1.8 2.9Z"
        fill="var(--surface-no-blur)"
      />
    </svg>
  );
}
