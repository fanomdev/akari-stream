'use client';

import {
  AlertTriangle,
  Captions,
  Check,
  ChevronsLeft,
  ChevronsRight,
  Gauge,
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type Hls from 'hls.js';
import { useLibrary } from '@/components/providers/LibraryProvider';
import type { ContentKind, PlaybackSource } from '@/lib/types';
import { cn, formatSeconds, isHttpUrl } from '@/lib/utils';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const SAVE_INTERVAL_MS = 5000;
const VOLUME_KEY = 'akari:player:volume';
const RATE_KEY = 'akari:player:rate';

interface TheatreProps {
  movie: {
    id: string;
    title: string;
    poster?: string | null;
    backdrop?: string | null;
    year?: number | null;
    duration?: number | null;
    license?: string | null;
    attribution?: string | null;
  };
  sources: PlaybackSource[];
  initialSourceId?: string;
  /** Movie is the default so existing film screens keep their behaviour. */
  kind?: ContentKind;
  episode?: number;
  /** Anime pages render their own server pills, so hide the built-in selector. */
  showSourceSelector?: boolean;
}

function readStoredNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key: string, value: number | string): void {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Preference persistence is optional.
  }
}

export function Theatre({ movie, sources, initialSourceId, kind = 'movie', episode = 1, showSourceSelector = true }: TheatreProps) {
  const { getProgress, saveProgress, clearProgress } = useLibrary();
  const getProgressRef = useRef(getProgress);
  const saveProgressRef = useRef(saveProgress);
  const clearProgressRef = useRef(clearProgress);
  getProgressRef.current = getProgress;
  saveProgressRef.current = saveProgress;
  clearProgressRef.current = clearProgress;

  const [sourceId, setSourceId] = useState(() =>
    initialSourceId && sources.some((candidate) => candidate.id === initialSourceId) ? initialSourceId : sources[0].id,
  );
  const [reloadKey, setReloadKey] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [resumeNotice, setResumeNotice] = useState<number | null>(null);
  const [subtitleLang, setSubtitleLang] = useState('off');
  const [subtitleError, setSubtitleError] = useState(false);
  const [captionText, setCaptionText] = useState('');
  const [pipAvailable, setPipAvailable] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const lastSavedRef = useRef(0);
  const pendingRef = useRef<{ time: number; play: boolean } | null>(null);
  const resumeAppliedRef = useRef(false);
  const suppressSaveRef = useRef(false);
  const sourceIdRef = useRef(sourceId);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);
  const rateRef = useRef(rate);
  const currentTimeRef = useRef(currentTime);
  const durationRef = useRef(duration);
  const playingRef = useRef(playing);
  const errorRef = useRef(error);
  const prefsLoadedRef = useRef(false);

  sourceIdRef.current = sourceId;
  volumeRef.current = volume;
  mutedRef.current = muted;
  rateRef.current = rate;
  currentTimeRef.current = currentTime;
  durationRef.current = duration;
  playingRef.current = playing;
  errorRef.current = error;

  const source = useMemo(() => sources.find((candidate) => candidate.id === sourceId) ?? sources[0], [sourceId, sources]);
  const subtitles = source.subtitles ?? [];

  const persist = useCallback(
    (position?: number, force = false) => {
      const video = videoRef.current;
      const time = position ?? video?.currentTime ?? currentTimeRef.current;
      const total = video?.duration && Number.isFinite(video.duration) ? video.duration : durationRef.current;
      if (!Number.isFinite(time) || !total || total <= 0) return;
      const now = Date.now();
      if (!force && now - lastSavedRef.current < SAVE_INTERVAL_MS) return;
      lastSavedRef.current = now;
      saveProgressRef.current({
        kind,
        id: movie.id,
        title: movie.title,
        poster: movie.poster ?? null,
        episode,
        sourceId: sourceIdRef.current,
        sourceLabel: sources.find((candidate) => candidate.id === sourceIdRef.current)?.label ?? 'Film',
        position: time,
        duration: total,
      });
    },
    [movie.id, movie.poster, movie.title, sources],
  );

  const saveNowRef = useRef(persist);
  saveNowRef.current = persist;

  // Persist on pause, page hide, and unmount.
  useEffect(() => {
    const onPageHide = () => saveNowRef.current(undefined, true);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') saveNowRef.current(undefined, true);
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
      saveNowRef.current(undefined, true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  // Load stored player preferences once on the client.
  useEffect(() => {
    const storedVolume = readStoredNumber(VOLUME_KEY, 1, 0, 1);
    const storedRate = readStoredNumber(RATE_KEY, 1, 0.5, 2);
    setVolume(storedVolume);
    volumeRef.current = storedVolume;
    setRate(SPEEDS.includes(storedRate) ? storedRate : 1);
    prefsLoadedRef.current = true;
    setPipAvailable(Boolean(document.pictureInPictureEnabled && typeof HTMLVideoElement.prototype.requestPictureInPicture === 'function'));
  }, []);

  // Load the active source (native MP4 or HLS through hls.js).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    let hls: Hls | null = null;
    suppressSaveRef.current = true;
    resumeAppliedRef.current = false;
    setError(null);
    setErrorDetail(null);
    setLoading(true);
    setEnded(false);
    setSubtitleError(false);
    setSubtitleLang('off');
    setBufferedEnd(0);
    try {
      video.pause();
    } catch {
      // Ignore pause failures before a source is attached.
    }

    const active = sources.find((candidate) => candidate.id === sourceId) ?? sources[0];

    if (active.kind === 'hls') {
      void (async () => {
        try {
          const mod = await import('hls.js');
          if (cancelled) return;
          const Hls = mod.default;
          const canNative = video.canPlayType('application/vnd.apple.mpegurl');
          if (!Hls.isSupported() && canNative) {
            video.src = active.url;
            video.load();
            return;
          }
          if (!Hls.isSupported()) {
            if (!cancelled) {
              setLoading(false);
              setError('This browser cannot play HLS streams. Try another source or a current browser.');
            }
            return;
          }
          hls = new Hls({ enableWorker: true, capLevelToPlayerSize: true });
          let networkRetries = 0;
          let mediaRetries = 0;
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (cancelled || !data.fatal) return;
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 1) {
              networkRetries += 1;
              hls?.startLoad();
              return;
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 1) {
              mediaRetries += 1;
              hls?.recoverMediaError();
              return;
            }
            const status = data.response?.code;
            const reason = [data.details, status ? `HTTP ${status}` : null].filter(Boolean).join(' · ');
            setErrorDetail(reason || null);
            setLoading(false);
            setError('This HLS source could not be played. Try another source or retry.');
          });
          hls.attachMedia(video);
          hls.on(Hls.Events.MEDIA_ATTACHED, () => {
            if (!cancelled) hls?.loadSource(active.url);
          });
        } catch {
          if (!cancelled) {
            setLoading(false);
            setError('The HLS player failed to load. Check your connection and retry.');
          }
        }
      })();
    } else {
      video.src = active.url;
      video.load();
    }

    return () => {
      cancelled = true;
      if (hls) {
        try {
          hls.destroy();
        } catch {
          // Ignore teardown races.
        }
      }
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore teardown races.
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceId, reloadKey]);

  // Apply text-track selection whenever the source or chosen language changes.
  // The active track stays in "hidden" mode so the browser still loads its cues
  // while AKARI draws the captions itself, above the control bar.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const tracks = video.textTracks;
    let activeTrack: TextTrack | null = null;
    for (let index = 0; index < tracks.length; index += 1) {
      const track = tracks[index];
      if (subtitleLang !== 'off' && track.language === subtitleLang) {
        track.mode = 'hidden';
        activeTrack = track;
      } else {
        track.mode = 'disabled';
      }
    }
    setCaptionText('');
    if (!activeTrack) return;

    const selected = activeTrack;
    const sync = () => {
      const parts: string[] = [];
      const cues = selected.activeCues;
      if (cues) {
        for (let index = 0; index < cues.length; index += 1) {
          const cue = cues[index] as VTTCue;
          const text = typeof cue.text === 'string' ? cue.text.replace(/<[^>]*>/g, '').trim() : '';
          if (text) parts.push(text);
        }
      }
      setCaptionText(parts.join('\n'));
    };
    const onCueChange = () => sync();
    const onCueLoad = () => sync();
    selected.addEventListener('cuechange', onCueChange);
    selected.addEventListener('load', onCueLoad);
    sync();
    // Cue loading may complete between mode changes; a short poll covers browsers
    // that do not fire "load" for tracks that were already fetched.
    const settle = window.setInterval(sync, 500);
    const stopSettle = window.setTimeout(() => window.clearInterval(settle), 6000);
    return () => {
      selected.removeEventListener('cuechange', onCueChange);
      selected.removeEventListener('load', onCueLoad);
      window.clearInterval(settle);
      window.clearTimeout(stopSettle);
    };
  }, [subtitleLang, sourceId, reloadKey, loading]);

  // Fullscreen state sync.
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement && document.fullscreenElement === containerRef.current));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (playingRef.current && !errorRef.current && document.activeElement?.tagName !== 'SELECT') {
        setShowControls(false);
      }
    }, 3000);
  }, []);

  const revealControls = useCallback(() => {
    setShowControls(true);
    scheduleHide();
  }, [scheduleHide]);

  const announce = useCallback((message: string) => {
    setStatusMessage(message);
    window.setTimeout(() => setStatusMessage((current) => (current === message ? '' : current)), 1600);
  }, []);

  const safePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      await video.play();
    } catch {
      setPlaying(false);
      setShowControls(true);
    }
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || errorRef.current) return;
    if (video.paused || video.ended) {
      if (video.ended) video.currentTime = 0;
      void safePlay();
    } else {
      video.pause();
    }
    revealControls();
  }, [revealControls, safePlay]);

  const seekTo = useCallback((time: number) => {
    const video = videoRef.current;
    if (!video) return;
    const max = video.duration && Number.isFinite(video.duration) ? video.duration : durationRef.current;
    if (!max) return;
    const next = Math.min(max, Math.max(0, time));
    video.currentTime = next;
    setCurrentTime(next);
    setEnded(false);
    if (resumeNotice !== null) setResumeNotice(null);
  }, [resumeNotice]);

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video) return;
      seekTo(video.currentTime + delta);
      revealControls();
    },
    [revealControls, seekTo],
  );

  const adjustVolume = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video) return;
    const next = Math.min(1, Math.max(0, Math.round(value * 100) / 100));
    video.volume = next;
    video.muted = next === 0;
    setVolume(next);
    setMuted(next === 0);
    writeStored(VOLUME_KEY, next);
    revealControls();
  }, [revealControls]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    if (!nextMuted && video.volume === 0) {
      video.volume = 0.6;
      setVolume(0.6);
      writeStored(VOLUME_KEY, 0.6);
    }
    setMuted(nextMuted);
    revealControls();
  }, [revealControls]);

  const toggleFullscreen = useCallback(() => {
    const element = containerRef.current;
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!element || !video) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (element.requestFullscreen) {
      void element.requestFullscreen().catch(() => {
        video.webkitEnterFullscreen?.();
      });
    } else {
      video.webkitEnterFullscreen?.();
    }
    revealControls();
  }, [revealControls]);

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      setPipAvailable(false);
    }
  }, []);

  // Keyboard shortcuts. Form controls keep their native key behaviour.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target.isContentEditable) return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === ' ' || event.key.toLowerCase() === 'k') {
        if (target?.tagName === 'BUTTON' || target?.tagName === 'A') return;
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        seekBy(-5);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        seekBy(5);
      } else if (event.key.toLowerCase() === 'j') {
        seekBy(-10);
      } else if (event.key.toLowerCase() === 'l') {
        seekBy(10);
      } else if (event.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (event.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        adjustVolume(volumeRef.current + 0.05);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        adjustVolume(volumeRef.current - 0.05);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adjustVolume, seekBy, toggleFullscreen, toggleMute, togglePlay]);

  function handleLoadedMetadata() {
    const video = videoRef.current;
    if (!video) return;
    suppressSaveRef.current = false;
    setDuration(video.duration && Number.isFinite(video.duration) ? video.duration : 0);
    if (prefsLoadedRef.current) {
      video.volume = volumeRef.current;
      video.muted = mutedRef.current;
      video.playbackRate = rateRef.current;
    }
    if (resumeAppliedRef.current) return;
    resumeAppliedRef.current = true;

    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending) {
      try {
        video.currentTime = Math.min(pending.time, Number.isFinite(video.duration) ? video.duration : pending.time);
      } catch {
        // Seeking before the media is seekable is safe to skip.
      }
      if (resumeNotice !== null) setResumeNotice(null);
      if (pending.play) void safePlay();
      return;
    }

    const saved = getProgressRef.current(kind, movie.id, episode, sourceIdRef.current);
    if (
      saved &&
      !saved.completed &&
      saved.position > 5 &&
      Number.isFinite(video.duration) &&
      video.duration > 0 &&
      saved.position < video.duration - 5
    ) {
      try {
        video.currentTime = saved.position;
        setCurrentTime(saved.position);
        setResumeNotice(saved.position);
        if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = window.setTimeout(() => setResumeNotice(null), 8000);
      } catch {
        // Ignore unseekable sources.
      }
    }
  }

  function handleTimeUpdate() {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime);
    const total = video.duration && Number.isFinite(video.duration) ? video.duration : 0;
    if (total) setDuration(total);
    if (playingRef.current) persist();
    updateBuffered(video);
  }

  function updateBuffered(video: HTMLVideoElement) {
    if (!video.buffered.length) return;
    let end = 0;
    for (let index = 0; index < video.buffered.length; index += 1) {
      if (video.buffered.start(index) <= video.currentTime + 1) {
        end = Math.max(end, video.buffered.end(index));
      }
    }
    setBufferedEnd(end);
  }

  function handlePlaying() {
    suppressSaveRef.current = false;
    setPlaying(true);
    setLoading(false);
    setError(null);
    setEnded(false);
    revealControls();
  }

  function handlePause() {
    setPlaying(false);
    setShowControls(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    const video = videoRef.current;
    if (suppressSaveRef.current) return;
    if (video && video.readyState >= 2 && !video.ended) {
      persist(video.currentTime, true);
    }
  }

  function handleEnded() {
    setPlaying(false);
    setEnded(true);
    setShowControls(true);
    const total = videoRef.current?.duration || durationRef.current;
    if (total && Number.isFinite(total)) {
      persist(total, true);
      saveProgressRef.current({
        kind,
        id: movie.id,
        title: movie.title,
        poster: movie.poster ?? null,
        episode,
        sourceId: sourceIdRef.current,
        sourceLabel: source.label,
        position: total,
        duration: total,
      });
    }
  }

  function handleVideoError() {
    const video = videoRef.current;
    if (!video) return;
    if (video.error?.code === 1) return; // MEDIA_ERR_ABORTED: a source switch or teardown.
    setLoading(false);
    setPlaying(false);
    setErrorDetail(video.error?.message || null);
    setError(
      video.error?.code === 2
        ? 'This stream could not be reached. The provider may be busy or offline. Retry, or switch to another source.'
        : 'This source could not be decoded by your browser. Try another quality or source.',
    );
  }

  function switchSource(nextId: string) {
    if (nextId === sourceId) return;
    const video = videoRef.current;
    persist(undefined, true);
    pendingRef.current =
      video && video.readyState >= 1 && video.duration && Number.isFinite(video.duration)
        ? { time: video.currentTime, play: !video.paused && !video.ended }
        : null;
    setResumeNotice(null);
    setError(null);
    setErrorDetail(null);
    setSourceId(nextId);
  }

  function retry() {
    const video = videoRef.current;
    pendingRef.current =
      video && video.readyState >= 1 && video.duration && Number.isFinite(video.duration)
        ? { time: video.currentTime, play: false }
        : null;
    setError(null);
    setErrorDetail(null);
    setReloadKey((value) => value + 1);
  }

  function startOver() {
    clearProgressRef.current(kind, movie.id, episode, sourceIdRef.current);
    lastSavedRef.current = 0;
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    setResumeNotice(null);
    seekTo(0);
    const video = videoRef.current;
    if (video) {
      try {
        video.currentTime = 0;
      } catch {
        // Ignore.
      }
    }
  }

  function changeRate(next: number) {
    const video = videoRef.current;
    setRate(next);
    writeStored(RATE_KEY, next);
    if (video) video.playbackRate = next;
  }

  function changeSubtitle(next: string) {
    setSubtitleLang(next);
    setSubtitleError(false);
  }

  const percent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const bufferedPercent = duration > 0 ? Math.min(100, Math.max(percent, (bufferedEnd / duration) * 100)) : 0;
  const rangeStyle = { '--played': `${percent}%`, '--buffered': `${bufferedPercent}%` } as CSSProperties;
  const controlsVisible = showControls || !playing || Boolean(error) || resumeNotice !== null;
  const effectiveVolume = muted ? 0 : volume;
  const VolumeIcon = effectiveVolume === 0 ? VolumeX : effectiveVolume < 0.5 ? Volume1 : Volume2;
  const licenceLink = isHttpUrl(source.licenseUrl) ? source.licenseUrl : null;

  return (
    <div>
      <div
        ref={containerRef}
        tabIndex={0}
        role="region"
        aria-label={`${movie.title} player`}
        onMouseMove={revealControls}
        onMouseLeave={() => {
          if (playingRef.current && !errorRef.current) {
            if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
            hideTimerRef.current = window.setTimeout(() => {
              if (playingRef.current && !errorRef.current && document.activeElement?.tagName !== 'SELECT') setShowControls(false);
            }, 1800);
          }
        }}
        onFocusCapture={() => {
          setShowControls(true);
          if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
        }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) scheduleHide();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
        }}
        className="player-shell group relative aspect-video w-full select-none overflow-hidden rounded-2xl border border-bone-50/[0.1] bg-black shadow-[0_28px_80px_rgba(0,0,0,0.5)] outline-none focus-visible:ring-2 focus-visible:ring-persimmon-400"
      >
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full bg-black object-contain"
          poster={movie.backdrop || movie.poster || undefined}
          playsInline
          preload="metadata"
          onClick={togglePlay}
          onDoubleClick={toggleFullscreen}
          onLoadedMetadata={handleLoadedMetadata}
          onLoadedData={() => {
            const video = videoRef.current;
            if (video) updateBuffered(video);
          }}
          onCanPlay={() => setLoading(false)}
          onWaiting={() => {
            if (!errorRef.current) setLoading(true);
          }}
          onPlaying={handlePlaying}
          onPlay={() => {
            setPlaying(true);
            setEnded(false);
          }}
          onPause={handlePause}
          onTimeUpdate={handleTimeUpdate}
          onProgress={() => {
            const video = videoRef.current;
            if (video) updateBuffered(video);
          }}
          onEnded={handleEnded}
          onError={handleVideoError}
          onVolumeChange={(event) => {
            const video = event.currentTarget;
            setMuted(video.muted);
            setVolume(video.volume);
          }}
          onRateChange={(event) => {
            const next = event.currentTarget.playbackRate;
            if (next !== rateRef.current) {
              rateRef.current = next;
              setRate(next);
            }
          }}
        >
          {subtitles.map((track) => (
            <track
              key={`${source.id}-${track.lang}-${track.src}`}
              kind="subtitles"
              src={track.src}
              srcLang={track.lang}
              label={track.label}
              onError={() => setSubtitleError(true)}
            />
          ))}
        </video>

        {/* Click-to-play hit area sits above the video only while paused and idle. */}
        {!playing && !loading && !error && !ended ? (
          <button
            type="button"
            onClick={togglePlay}
            aria-label={`Play ${movie.title}`}
            className="absolute inset-0 z-10 m-auto flex h-[72px] w-[72px] items-center justify-center rounded-full border border-bone-50/25 bg-ink-950/70 text-bone-50 backdrop-blur-md transition-transform hover:scale-[1.04] hover:bg-ink-950/85 sm:h-[84px] sm:w-[84px]"
          >
            <Play size={30} strokeWidth={1.5} fill="currentColor" className="ml-1" aria-hidden />
          </button>
        ) : null}

        {ended && !error ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-ink-950/80 px-5 text-center backdrop-blur-[2px]">
            <p className="eyebrow">The end</p>
            <p className="display-title text-[34px] leading-none text-bone-50 sm:text-[44px]">{movie.title}</p>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button type="button" onClick={togglePlay} className="btn btn-primary">
                <RotateCcw size={16} strokeWidth={1.75} aria-hidden />
                Watch again
              </button>
              <Link href={`/${kind === 'anime' ? 'anime' : 'movie'}/${movie.id}`} className="btn btn-secondary">
                Back to {kind === 'anime' ? 'anime' : 'film'} details
              </Link>
            </div>
          </div>
        ) : null}

        {loading && !error && !ended ? (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-ink-950/35" role="status">
            <LoaderCircle size={30} className="animate-spin text-bone-50" aria-hidden />
            <span className="text-xs font-medium text-bone-100">Loading {source.label}…</span>
          </div>
        ) : null}

        {error ? (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-ink-950/90 px-5 py-8 backdrop-blur-sm">
            <div className="w-full max-w-md text-center" role="alert">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-persimmon-400/30 bg-persimmon-400/10 text-persimmon-300">
                <AlertTriangle size={21} strokeWidth={1.5} aria-hidden />
              </span>
              <h2 className="display-title mt-4 text-[28px] leading-none text-bone-50">Playback stopped</h2>
              <p className="mt-3 text-pretty text-sm leading-relaxed text-bone-300">{error}</p>
              {errorDetail ? (
                <p className="mt-2 break-words text-xs leading-relaxed text-bone-500">Reason: {errorDetail}</p>
              ) : null}
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button type="button" onClick={retry} className="btn btn-primary">
                  <RotateCw size={15} strokeWidth={1.75} aria-hidden />
                  Retry this source
                </button>
                {sources.length > 1
                  ? sources
                      .filter((candidate) => candidate.id !== source.id)
                      .slice(0, 3)
                      .map((candidate) => (
                        <button key={candidate.id} type="button" onClick={() => switchSource(candidate.id)} className="btn btn-secondary">
                          Try {candidate.label}
                        </button>
                      ))
                  : null}
              </div>
              <p className="mt-4 text-xs text-bone-500">
                Sources come from the configured stream provider.{' '}
                <Link href={`/${kind === 'anime' ? 'anime' : 'movie'}/${movie.id}`} className="underline decoration-bone-50/25 underline-offset-4 hover:text-bone-200">
                  Back to {kind === 'anime' ? 'anime' : 'film'} details
                </Link>
              </p>
            </div>
          </div>
        ) : null}

        {resumeNotice !== null && !error && !ended ? (
          <div className="absolute left-3 top-3 z-30 flex max-w-[calc(100%-24px)] animate-fade-rise items-center gap-2 rounded-xl border border-bone-50/[0.15] bg-ink-950/85 px-3 py-2 text-xs text-bone-100 shadow-lg backdrop-blur-md sm:left-4 sm:top-4 sm:gap-3 sm:px-4 sm:py-2.5">
            <span className="truncate">
              Resuming from <span className="font-semibold tabular-nums text-bone-50">{formatSeconds(resumeNotice)}</span>
            </span>
            <button
              type="button"
              onClick={startOver}
              className="shrink-0 rounded-md bg-bone-50/[0.12] px-2.5 py-1.5 font-semibold text-bone-50 transition-colors hover:bg-bone-50/20"
            >
              Start over
            </button>
          </div>
        ) : null}

        {/* Captions are drawn above the control bar so the gradient never dims them. */}
        {subtitleLang !== 'off' && captionText && !error ? (
          <div
            className="pointer-events-none absolute inset-x-0 z-10 flex justify-center px-3 transition-[bottom] duration-200 sm:px-6"
            style={{ bottom: controlsVisible ? 92 : 20 }}
            aria-hidden="true"
          >
            <p className="max-w-[min(100%,44rem)] whitespace-pre-line rounded-lg bg-black/75 px-3 py-1.5 text-center text-[15px] font-medium leading-snug text-white shadow-[0_2px_12px_rgba(0,0,0,0.55)] sm:text-lg">
              {captionText}
            </p>
          </div>
        ) : null}

        <div
          className={cn(
            'absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/65 to-transparent px-3 pb-2.5 pt-10 transition-opacity duration-200 sm:px-4 sm:pb-3.5',
            controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
          role="group"
          aria-label="Player controls"
          onFocusCapture={() => setShowControls(true)}
        >
          <div className="flex items-center gap-2.5 sm:gap-3">
            <span className="w-11 shrink-0 text-right text-[11px] tabular-nums text-bone-100 sm:w-12 sm:text-xs">{formatSeconds(currentTime)}</span>
            <div className="relative flex h-6 flex-1 items-center">
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 0}
                step={0.1}
                value={Math.min(currentTime, duration > 0 ? duration : 0)}
                onChange={(event) => seekTo(Number(event.target.value))}
                aria-label="Seek"
                aria-valuetext={`${formatSeconds(currentTime)} of ${formatSeconds(duration)}`}
                disabled={!duration}
                className="player-range w-full"
                style={rangeStyle}
              />
            </div>
            <span className="hidden w-12 shrink-0 text-[11px] tabular-nums text-bone-300 sm:block sm:text-xs">{formatSeconds(duration)}</span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-0.5 gap-y-1 sm:mt-1.5 sm:gap-x-1">
            <button type="button" onClick={togglePlay} className="icon-button !h-10 !w-10 !text-bone-50" aria-label={playing ? 'Pause' : 'Play'} disabled={Boolean(error)}>
              {playing ? <Pause size={20} strokeWidth={1.75} fill="currentColor" aria-hidden /> : <Play size={20} strokeWidth={1.75} fill="currentColor" aria-hidden />}
            </button>
            <button type="button" onClick={() => seekBy(-10)} className="icon-button hidden !h-10 !w-10 sm:inline-flex" aria-label="Back 10 seconds">
              <ChevronsLeft size={19} strokeWidth={1.5} aria-hidden />
            </button>
            <button type="button" onClick={() => seekBy(10)} className="icon-button hidden !h-10 !w-10 sm:inline-flex" aria-label="Forward 10 seconds">
              <ChevronsRight size={19} strokeWidth={1.5} aria-hidden />
            </button>

            <div className="ml-0.5 flex items-center sm:ml-1.5">
              <button type="button" onClick={toggleMute} className="icon-button !h-10 !w-10" aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}>
                <VolumeIcon size={19} strokeWidth={1.5} aria-hidden />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={effectiveVolume}
                onChange={(event) => adjustVolume(Number(event.target.value))}
                aria-label="Volume"
                className="player-range hidden w-[74px] sm:block"
                style={{ '--played': `${Math.round(effectiveVolume * 100)}%`, '--buffered': `${Math.round(effectiveVolume * 100)}%` } as CSSProperties}
              />
            </div>

            <span className="hidden flex-1 sm:block" />

            <div className="flex items-center gap-0.5 sm:gap-1">
              <label className="relative inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-bone-200 transition-colors hover:bg-bone-50/[0.08] hover:text-bone-50">
                <Captions size={17} strokeWidth={1.5} aria-hidden />
                <span className="sr-only">Subtitles</span>
                <select
                  value={subtitleLang}
                  onChange={(event) => changeSubtitle(event.target.value)}
                  aria-label="Subtitles"
                  className="max-w-[74px] cursor-pointer appearance-none bg-transparent pr-4 text-xs font-medium text-inherit outline-none sm:max-w-[92px]"
                  style={{
                    backgroundImage:
                      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23d9d1c4' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
                    backgroundRepeat: 'no-repeat',
                    backgroundPosition: 'right center',
                  }}
                >
                  <option value="off" className="bg-ink-900 text-bone-50">
                    {subtitles.length ? 'Off' : 'No subs'}
                  </option>
                  {subtitles.map((track) => (
                    <option key={track.lang} value={track.lang} className="bg-ink-900 text-bone-50">
                      {track.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-bone-200 transition-colors hover:bg-bone-50/[0.08] hover:text-bone-50">
                <Gauge size={17} strokeWidth={1.5} aria-hidden />
                <span className="sr-only">Playback speed</span>
                <select
                  value={rate}
                  onChange={(event) => changeRate(Number(event.target.value))}
                  aria-label="Playback speed"
                  className="hidden cursor-pointer appearance-none bg-transparent pr-3 text-xs font-medium text-inherit outline-none sm:block"
                  style={{
                    backgroundImage:
                      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23d9d1c4' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
                    backgroundRepeat: 'no-repeat',
                    backgroundPosition: 'right center',
                  }}
                >
                  {SPEEDS.map((speed) => (
                    <option key={speed} value={speed} className="bg-ink-900 text-bone-50">
                      {speed}×
                    </option>
                  ))}
                </select>
              </label>

              {pipAvailable ? (
                <button type="button" onClick={() => void togglePip()} className="icon-button hidden !h-10 !w-10 md:inline-flex" aria-label="Picture in picture">
                  <PictureInPicture2 size={18} strokeWidth={1.5} aria-hidden />
                </button>
              ) : null}
              <button type="button" onClick={toggleFullscreen} className="icon-button !h-10 !w-10" aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}>
                {fullscreen ? <Minimize size={19} strokeWidth={1.5} aria-hidden /> : <Maximize size={19} strokeWidth={1.5} aria-hidden />}
              </button>
            </div>
          </div>
        </div>

        <span className="sr-only" role="status" aria-live="polite">
          {statusMessage}
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-bone-400">
            <span>{movie.year ?? ''}</span>
            {duration > 0 ? <span className="tabular-nums">{formatSeconds(duration)}</span> : null}
            <span className="inline-flex items-center gap-1.5 text-moss-300">
              <Check size={12} strokeWidth={2} aria-hidden />
              {kind === 'anime' ? 'Anime episode stream' : 'Streaming from the Internet Archive'}
            </span>
          </div>
          <p className="mt-2 max-w-3xl text-pretty text-xs leading-relaxed text-bone-400">
            {source.attribution || movie.attribution}
            {subtitleError ? ' Subtitles for this source could not be loaded; playback continues without them.' : ''}
          </p>
          {source.license ? (
            <p className="mt-1 text-xs text-bone-500">
              License: {source.license}
              {licenceLink ? (
                <>
                  {' · '}
                  <a href={licenceLink} target="_blank" rel="noreferrer" className="underline decoration-bone-50/25 underline-offset-4 hover:text-bone-200">
                    Read the license
                  </a>
                </>
              ) : null}
            </p>
          ) : null}
        </div>

        {showSourceSelector && sources.length > 1 ? (
          <div className="shrink-0" role="group" aria-label="Video sources">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-bone-500">Source & quality</p>
            <div className="flex flex-wrap gap-2">
              {sources.map((candidate) => {
                const active = candidate.id === source.id;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => switchSource(candidate.id)}
                    className={cn(
                      'min-h-[40px] rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                      active
                        ? 'border-bone-50 bg-bone-50 text-ink-950'
                        : 'border-bone-50/[0.12] bg-ink-900 text-bone-200 hover:border-bone-50/30 hover:text-bone-50',
                    )}
                  >
                    <span className="block font-semibold">{candidate.label}</span>
                    <span className={cn('mt-0.5 block text-[11px]', active ? 'text-ink-700' : 'text-bone-500')}>
                      {candidate.provider} · {candidate.kind.toUpperCase()}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-bone-50/[0.07] bg-ink-900/60 px-4 py-3 text-xs text-bone-400">
        <span className="font-medium text-bone-300">Keyboard</span>
        <Shortcut keys="Space / K" label="Play or pause" />
        <Shortcut keys="← / →" label="Skip 5s" />
        <Shortcut keys="J / L" label="Skip 10s" />
        <Shortcut keys="↑ / ↓" label="Volume" />
        <Shortcut keys="M" label="Mute" />
        <Shortcut keys="F" label="Fullscreen" />
        <span className="text-bone-500">Tip: switching sources keeps your place.</span>
      </div>
    </div>
  );
}

function Shortcut({ keys, label }: { keys: string; label: string }): ReactNode {
  return (
    <span className="inline-flex items-center gap-1.5">
      <kbd className="rounded border border-bone-50/[0.12] bg-ink-950 px-1.5 py-0.5 font-sans text-[11px] text-bone-200">{keys}</kbd>
      {label}
    </span>
  );
}
