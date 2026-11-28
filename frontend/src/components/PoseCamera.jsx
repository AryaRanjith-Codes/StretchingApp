import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

/* ------------------------------------------------------------------ *
 *  PoseCamera
 *  ----------
 *  Pure UI shell for the player's live camera feed. No pose-detection
 *  logic lives in this file — it owns only:
 *    • the MediaStream lifecycle (start / stop / switch front↔back)
 *    • the visible state machine (idle / requesting / active / denied /
 *      no_camera_found / error)
 *    • an overlay slot sitting flush on top of <video>, wired to the
 *      same element size, where a pose skeleton canvas will later draw
 *
 *  Integration seams for the future pose engine are marked with
 *  // POSE-ENGINE-SEAM comments — those are the only lines the engine
 *  needs to plug into, so adding MediaPipe / MoveNet / TF.js later
 *  doesn't force a UI rewrite.
 * ------------------------------------------------------------------ */

const STATES = Object.freeze({
  IDLE: 'idle',
  REQUESTING: 'requesting_permission',
  ACTIVE: 'active',
  DENIED: 'denied',
  NO_CAMERA: 'no_camera_found',
  ERROR: 'error',
});

function classifyMediaError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return STATES.DENIED;
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return STATES.NO_CAMERA;
  }
  return STATES.ERROR;
}

const PoseCamera = forwardRef(function PoseCamera(
  {
    title = 'Live camera',
    subtitle = 'Keep your whole body in frame — stand about 2 metres back.',
    // POSE-ENGINE-SEAM (1): parent decides whether tracking is "on".
    // The UI reflects it as a glowing badge; it doesn't drive anything else.
    isPoseEngineActive = false,
    statusBadge = null,
    // POSE-ENGINE-SEAM (2): slot rendered flush over the <video>, sized to
    // match it. Pass a <canvas> that draws skeletons/keypoints; it will
    // receive the video element's actual bounding box via render-prop args.
    overlaySlot = null,
    // POSE-ENGINE-SEAM (3): fired once when the stream is live and the
    // <video> has metadata (size known). Hand this to your engine to
    // start inference. Returns the HTMLVideoElement and the MediaStream.
    onStreamReady,
    // POSE-ENGINE-SEAM (4): fired on any stop — switch-off, flip, unmount,
    // error. Engine should release buffers / cancel RAF here.
    onStreamStop,
    // POSE-ENGINE-SEAM (5): optional per-frame callback. Enabled only when
    // provided, so pages that don't need it pay no RAF cost.
    onFrameReady,
    className = '',
  },
  externalRef,
) {
  const [status, setStatus] = useState(STATES.IDLE);
  const [facing, setFacing] = useState('user'); // 'user' | 'environment'
  const [multiCamera, setMultiCamera] = useState(false);
  const [errorDetail, setErrorDetail] = useState('');

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const frameLoopRef = useRef(0);

  // Expose the video element + a stop() helper upward, so a parent that
  // wants direct access (e.g. to feed a pose model) can grab them.
  useImperativeHandle(
    externalRef,
    () => ({
      get video() {
        return videoRef.current;
      },
      get stream() {
        return streamRef.current;
      },
      stop: () => stopStream(),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // ---- MediaStream lifecycle --------------------------------------
  const stopStream = useCallback(() => {
    if (frameLoopRef.current) {
      cancelAnimationFrame(frameLoopRef.current);
      frameLoopRef.current = 0;
    }
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      video.srcObject = null;
    }
    if (onStreamStop) onStreamStop();
  }, [onStreamStop]);

  const startStream = useCallback(
    async (wantFacing = facing) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorDetail('This browser does not expose camera access (getUserMedia).');
        setStatus(STATES.ERROR);
        return;
      }

      // Tear down any previous stream before we ask for a new one — this
      // matters most on the flip path, where holding two tracks at once
      // makes some mobile browsers refuse the second grant.
      stopStream();

      setStatus(STATES.REQUESTING);
      setErrorDetail('');

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: wantFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          // iOS Safari won't autoplay without an explicit play() even with
          // the playsInline attribute; swallow the AbortError that fires
          // if the component unmounted mid-await.
          try {
            await video.play();
          } catch {
            /* ignore */
          }
        }

        // Probe device list once we have permission — enumerateDevices
        // only returns labels / counts after the first grant on Safari.
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const cams = devices.filter((d) => d.kind === 'videoinput');
          setMultiCamera(cams.length > 1);
        } catch {
          setMultiCamera(false);
        }

        setStatus(STATES.ACTIVE);

        // POSE-ENGINE-SEAM (3) fires once per start.
        if (onStreamReady && video) onStreamReady({ video, stream });

        // POSE-ENGINE-SEAM (5): lightweight per-frame tick, opt-in.
        if (onFrameReady && video) {
          const tick = (ts) => {
            if (!streamRef.current) return;
            onFrameReady({ video, timestamp: ts });
            frameLoopRef.current = requestAnimationFrame(tick);
          };
          frameLoopRef.current = requestAnimationFrame(tick);
        }
      } catch (err) {
        const next = classifyMediaError(err);
        setErrorDetail(err?.message || String(err));
        setStatus(next);
        stopStream();
      }
    },
    [facing, stopStream, onStreamReady, onFrameReady],
  );

  const handleFlip = useCallback(() => {
    const next = facing === 'user' ? 'environment' : 'user';
    setFacing(next);
    if (status === STATES.ACTIVE) {
      startStream(next);
    }
  }, [facing, status, startStream]);

  // Release the camera on unmount — don't leave the tab's indicator on.
  useEffect(() => {
    return () => stopStream();
  }, [stopStream]);

  // ---- UI ----------------------------------------------------------
  const isActive = status === STATES.ACTIVE;
  const isRequesting = status === STATES.REQUESTING;
  const canFlip = multiCamera || status !== STATES.ACTIVE;

  return (
    <div
      className={
        'relative overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900/60 transition-colors ' +
        className
      }
    >
      {/* Header strip — title + pose-engine status badge */}
      <div className="flex items-center justify-between gap-3 border-b border-stone-200 dark:border-stone-800 px-4 py-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-serif text-base font-semibold text-stone-900 dark:text-stone-50">
            <CameraIcon className="h-4 w-4" />
            {title}
          </h3>
          <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400 truncate">
            {subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {statusBadge}
          <PoseEngineBadge active={isPoseEngineActive && isActive} />
        </div>
      </div>

      {/* Stage — 16:9 on desktop, 4:3 on narrow mobile. The video is always
          rendered so the ref is stable; the overlays sit on top. */}
      <div className="relative aspect-[4/3] sm:aspect-video bg-gradient-to-br from-stone-900 via-stone-950 to-black">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={
            'absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ' +
            (isActive ? 'opacity-100' : 'opacity-0') +
            // Mirror the self-view so movements track naturally.
            (facing === 'user' ? ' scale-x-[-1]' : '')
          }
        />

        {/* POSE-ENGINE-SEAM (2): overlay slot — sits on top of the video,
            same bounds, pointer-events pass through so UI controls below
            still work. The engine renders a <canvas> here. */}
        {isActive && overlaySlot && (
          <div className="pointer-events-none absolute inset-0">
            {typeof overlaySlot === 'function'
              ? overlaySlot({ videoEl: videoRef.current })
              : overlaySlot}
          </div>
        )}

        {/* State-specific overlays */}
        {status === STATES.IDLE && <IdleOverlay onStart={() => startStream()} />}
        {isRequesting && <RequestingOverlay />}
        {status === STATES.DENIED && (
          <DeniedOverlay onRetry={() => startStream()} detail={errorDetail} />
        )}
        {status === STATES.NO_CAMERA && (
          <NoCameraOverlay onRetry={() => startStream()} />
        )}
        {status === STATES.ERROR && (
          <ErrorOverlay onRetry={() => startStream()} detail={errorDetail} />
        )}

        {/* Framing guides only show while live — four corner brackets */}
        {isActive && <FramingGuides />}
      </div>

      {/* Controls strip */}
      <div className="flex flex-wrap items-center gap-2 border-t border-stone-200 dark:border-stone-800 px-4 py-3">
        {isActive ? (
          <button
            type="button"
            onClick={stopStream}
            className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-700 transition-colors dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-white"
          >
            <PowerIcon className="h-3.5 w-3.5" />
            Switch off camera
          </button>
        ) : (
          <button
            type="button"
            disabled={isRequesting}
            onClick={() => startStream()}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <PowerIcon className="h-3.5 w-3.5" />
            {isRequesting ? 'Starting…' : 'Switch on camera'}
          </button>
        )}

        <button
          type="button"
          onClick={handleFlip}
          disabled={!canFlip}
          title={
            multiCamera
              ? 'Flip camera'
              : status === STATES.ACTIVE
                ? 'Only one camera detected'
                : 'Choose which camera opens'
          }
          className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 hover:border-accent hover:text-accent transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-stone-200 disabled:hover:text-stone-700 dark:disabled:hover:border-stone-700 dark:disabled:hover:text-stone-200"
        >
          <FlipIcon className="h-3.5 w-3.5" />
          {facing === 'user' ? 'Front' : 'Back'}
        </button>

        <span className="ml-auto text-[11px] text-stone-500 dark:text-stone-400">
          On-device · no video leaves your phone
        </span>
      </div>
    </div>
  );
});

export default PoseCamera;

/* ------------------------------------------------------------------ *
 *  State-specific overlays
 * ------------------------------------------------------------------ */

function IdleOverlay({ onStart }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-gradient-to-b from-stone-950/70 via-stone-900/50 to-stone-950/80 p-6 text-center">
      <div className="relative">
        <span className="absolute inset-0 rounded-full bg-accent/30 blur-2xl animate-pulse" />
        <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-accent/15 ring-1 ring-accent/40 text-accent">
          <CameraIcon className="h-7 w-7" />
        </div>
      </div>
      <div className="max-w-xs">
        <p className="font-serif text-lg font-semibold text-white">
          Ready when you are
        </p>
        <p className="mt-1 text-xs text-stone-300">
          We&apos;ll ask for camera permission once. Stand so your whole body
          fits in the frame.
        </p>
      </div>
      <button
        type="button"
        onClick={onStart}
        className="group inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent/30 hover:bg-accent-hover transition-all hover:shadow-accent/50 hover:-translate-y-0.5"
      >
        <PowerIcon className="h-4 w-4" />
        Switch on camera
      </button>
    </div>
  );
}

function RequestingOverlay() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-stone-950/75 backdrop-blur-sm p-6 text-center">
      <div className="h-10 w-10 rounded-full border-2 border-stone-600 border-t-accent animate-spin" />
      <div>
        <p className="font-serif text-base font-semibold text-white">
          Waiting for camera permission
        </p>
        <p className="mt-1 text-xs text-stone-300 max-w-xs">
          Tap <span className="font-semibold text-white">Allow</span> in the
          browser prompt. If you miss it, you can always retry below.
        </p>
      </div>
    </div>
  );
}

function DeniedOverlay({ onRetry, detail }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-gradient-to-b from-rose-950/80 via-stone-950/80 to-stone-950/90 p-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-500/15 ring-1 ring-rose-500/40 text-rose-400">
        <LockIcon className="h-6 w-6" />
      </div>
      <div className="max-w-sm">
        <p className="font-serif text-lg font-semibold text-white">
          Camera access is blocked
        </p>
        <p className="mt-2 text-xs text-stone-300 leading-relaxed">
          Open your browser&apos;s site settings (tap the lock icon in the
          address bar, or <span className="font-semibold">Settings → Privacy
          → Camera</span> on iOS), allow camera for this site, then retry.
        </p>
        {detail && (
          <p className="mt-2 text-[10px] text-stone-500 italic">{detail}</p>
        )}
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/50 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-colors"
      >
        <RetryIcon className="h-3.5 w-3.5" />
        Try again
      </button>
    </div>
  );
}

function NoCameraOverlay({ onRetry }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-stone-950/85 p-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/15 ring-1 ring-amber-500/40 text-amber-400">
        <CameraOffIcon className="h-6 w-6" />
      </div>
      <div className="max-w-sm">
        <p className="font-serif text-lg font-semibold text-white">
          No camera detected
        </p>
        <p className="mt-2 text-xs text-stone-300 leading-relaxed">
          We couldn&apos;t find a camera on this device. Check that it&apos;s
          plugged in (desktop) or that another app isn&apos;t holding it,
          then retry.
        </p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-colors"
      >
        <RetryIcon className="h-3.5 w-3.5" />
        Retry
      </button>
    </div>
  );
}

function ErrorOverlay({ onRetry, detail }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-stone-950/85 p-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-stone-700/40 ring-1 ring-stone-500/40 text-stone-200">
        <WarnIcon className="h-6 w-6" />
      </div>
      <div className="max-w-sm">
        <p className="font-serif text-lg font-semibold text-white">
          Something went wrong starting the camera
        </p>
        {detail && (
          <p className="mt-2 text-[11px] text-stone-400 leading-relaxed break-words">
            {detail}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover transition-colors"
      >
        <RetryIcon className="h-3.5 w-3.5" />
        Retry
      </button>
    </div>
  );
}

function FramingGuides() {
  const corner = 'absolute h-6 w-6 border-white/70';
  return (
    <>
      <span className={`${corner} top-3 left-3 border-t-2 border-l-2 rounded-tl-lg`} />
      <span className={`${corner} top-3 right-3 border-t-2 border-r-2 rounded-tr-lg`} />
      <span className={`${corner} bottom-3 left-3 border-b-2 border-l-2 rounded-bl-lg`} />
      <span className={`${corner} bottom-3 right-3 border-b-2 border-r-2 rounded-br-lg`} />
    </>
  );
}

function PoseEngineBadge({ active }) {
  return (
    <span
      className={
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider transition-colors ' +
        (active
          ? 'bg-emerald-500/15 text-emerald-500'
          : 'bg-stone-200 text-stone-500 dark:bg-stone-800 dark:text-stone-400')
      }
    >
      <span
        className={
          'h-1.5 w-1.5 rounded-full ' +
          (active ? 'bg-emerald-500 animate-pulse' : 'bg-stone-400 dark:bg-stone-600')
        }
      />
      {active ? 'Pose tracking' : 'Pose idle'}
    </span>
  );
}

/* ------------------------------------------------------------------ *
 *  Icons — kept inline so this file is drop-in with no extra deps.
 * ------------------------------------------------------------------ */

function CameraIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="13" r="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CameraOffIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path d="M1 1l22 22" strokeLinecap="round" />
      <path d="M21 17V8a2 2 0 00-2-2h-4l-2-3H9l-2 3H5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 8v11a2 2 0 002 2h14" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PowerIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className}>
      <path d="M12 3v9" strokeLinecap="round" />
      <path d="M5.5 7.5a8 8 0 1013 0" strokeLinecap="round" />
    </svg>
  );
}

function FlipIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path d="M3 7h13l-3-3M21 17H8l3 3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LockIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <rect x="4" y="10" width="16" height="10" rx="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 10V7a4 4 0 118 0v3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RetryIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path d="M21 12a9 9 0 11-3-6.7L21 8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M21 3v5h-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function WarnIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path d="M12 3l10 18H2L12 3z" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 10v4M12 18h0" strokeLinecap="round" />
    </svg>
  );
}
