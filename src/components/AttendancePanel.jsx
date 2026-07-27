import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  Radio,
  QrCode,
  KeyRound,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  MapPin,
  Clock,
  GraduationCap,
} from "lucide-react";
import api from "../services/api.js";

// How often we re-check for a live class while nothing is happening.
const POLL_MS = 15000;

// Get the browser's current GPS fix as a plain {lat, lng, accuracy} object.
const getPosition = () =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Your browser doesn't support location access."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error("Location permission denied. Please allow location access and try again."));
        } else {
          reject(new Error("Couldn't get your location. Please try again."));
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });

export default function AttendancePanel() {
  const [status, setStatus] = useState("loading"); // loading | idle | live | marked | feedback
  const [session, setSession] = useState(null);
  const [myStatus, setMyStatus] = useState(null);

  const [mode, setMode] = useState("code"); // "code" | "scan"
  const [code, setCode] = useState("");
  const [marking, setMarking] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null); // { status, message } after a successful /mark

  const [scanSupported, setScanSupported] = useState(true);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const scanRafRef = useRef(null);
  const markingRef = useRef(false); // mirrors `marking` inside the scan loop without re-subscribing effects

  const fetchActive = useCallback(async () => {
    try {
      const res = await api.get("/api/attendance/active");
      const data = res.data || {};
      if (data.type === "feedback" && data.session) {
        setStatus("feedback");
        setSession(data.session);
        return;
      }
      if (data.session) {
        setSession(data.session);
        setMyStatus(data.myStatus);
        setStatus(data.alreadyMarked ? "marked" : "live");
      } else {
        setSession(null);
        setMyStatus(null);
        setStatus("idle");
      }
    } catch (err) {
      console.log(err);
      // Don't blow up the whole panel on a transient network error — just
      // stop showing a spinner and quietly retry on the next poll.
      setStatus((prev) => (prev === "loading" ? "idle" : prev));
    }
  }, []);

  useEffect(() => {
    fetchActive();
    const interval = setInterval(fetchActive, POLL_MS);
    return () => clearInterval(interval);
  }, [fetchActive]);

  const submitCode = useCallback(
    async (rawCode, sessionId) => {
      const normalized = String(rawCode || "").trim().toUpperCase();
      if (!normalized) {
        setError("Enter the attendance code.");
        return;
      }
      setError("");
      setMarking(true);
      markingRef.current = true;
      try {
        const gps = await getPosition();
        const res = await api.post("/api/attendance/mark", {
          code: normalized,
          sessionId: sessionId || session?._id,
          studentGPS: { lat: gps.lat, lng: gps.lng },
          studentAccuracy: gps.accuracy,
          mocked: false,
        });
        setResult({ status: res.data.status, message: res.data.message });
        setStatus("marked");
        setMyStatus(res.data.status);
      } catch (err) {
        setError(err?.response?.data?.error || err.message || "Couldn't mark attendance. Please try again.");
      } finally {
        setMarking(false);
        markingRef.current = false;
      }
    },
    [session]
  );

  const handleCodeSubmit = (e) => {
    e.preventDefault();
    submitCode(code, session?._id);
  };

  // ---- QR scanning: draw each camera frame to a hidden canvas and decode
  // it with jsQR. Works in any browser with getUserMedia — unlike the
  // native BarcodeDetector API, which only exists on Android Chrome/ChromeOS
  // and silently has no scanner at all on desktop browsers. ----
  const stopScan = useCallback(() => {
    if (scanRafRef.current) cancelAnimationFrame(scanRafRef.current);
    scanRafRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startScan = useCallback(async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanSupported(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const canvas = canvasRef.current || document.createElement("canvas");
      canvasRef.current = canvas;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });

      const tick = () => {
        const video = videoRef.current;
        if (!video) return;

        if (!markingRef.current && video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: "dontInvert",
          });

          if (decoded?.data) {
            const raw = decoded.data;
            let sessionId = session?._id;
            let scannedCode = raw;
            try {
              const parsed = JSON.parse(raw);
              if (parsed && parsed.c) {
                scannedCode = parsed.c;
                sessionId = parsed.s || sessionId;
              }
            } catch {
              // Not JSON — treat the raw QR text as the code itself.
            }
            stopScan();
            setMode("code");
            submitCode(scannedCode, sessionId);
            return;
          }
        }
        scanRafRef.current = requestAnimationFrame(tick);
      };
      scanRafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      setError("Couldn't access the camera. Please allow camera access, or use the code entry instead.");
      setScanSupported(false);
    }
  }, [session, stopScan, submitCode]);

  useEffect(() => {
    if (mode === "scan" && status === "live") {
      startScan();
    } else {
      stopScan();
    }
    return () => stopScan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, status]);

  if (status === "loading" || status === "idle") {
    return null;
  }

  // A feedback form is open for a class this student attended — nudge them,
  // but don't try to render the actual feedback form here.
  if (status === "feedback" && session) {
    return (
      <div className="mb-6 rounded-lg border border-amber-200/40 bg-black/50 p-5 backdrop-blur-2xl sm:mb-8 sm:p-6">
        <div className="flex items-center gap-3 text-amber-200">
          <AlertTriangle size={18} />
          <p className="text-sm font-bold uppercase tracking-[0.18em]">Feedback open</p>
        </div>
        <p className="mt-2 text-sm text-white/76">
          {session.subject} wants your feedback — check the Feedback tab to submit it.
        </p>
      </div>
    );
  }

  if (status === "marked") {
    const finalStatus = result?.status || myStatus;
    const isPresent = finalStatus === "present";
    const isFlagged = finalStatus === "flagged";
    return (
      <div
        className={`mb-6 rounded-lg border p-5 backdrop-blur-2xl sm:mb-8 sm:p-6 ${
          isPresent
            ? "border-emerald-300/40 bg-emerald-500/10"
            : isFlagged
            ? "border-amber-200/40 bg-amber-500/10"
            : "border-white/12 bg-black/50"
        }`}
      >
        <div
          className={`flex items-center gap-3 ${
            isPresent ? "text-emerald-200" : isFlagged ? "text-amber-200" : "text-white/70"
          }`}
        >
          {isPresent ? <CheckCircle2 size={20} /> : isFlagged ? <AlertTriangle size={20} /> : <XCircle size={20} />}
          <p className="text-sm font-bold uppercase tracking-[0.18em]">
            {isPresent ? "Marked present" : isFlagged ? "Pending review" : "Attendance recorded"}
          </p>
        </div>
        {session?.subject && (
          <p className="mt-2 text-sm text-white/76">
            {session.subject}
            {session.venue ? ` · ${session.venue}` : ""}
          </p>
        )}
        {result?.message && <p className="mt-1 text-xs text-white/50">{result.message}</p>}
      </div>
    );
  }

  // status === "live"
  return (
    <div className="mb-6 rounded-lg border border-cyan-200/35 bg-black/50 p-5 shadow-[0_0_34px_rgba(34,211,238,0.14)] backdrop-blur-2xl sm:mb-8 sm:p-6">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.25em] text-cyan-100">
        <Radio size={14} className="animate-pulse text-emerald-300" />
        Class live now
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <h3 className="text-lg font-black uppercase tracking-[0.06em] text-white sm:text-xl">
          {session?.subject}
        </h3>
        {session?.venue && (
          <span className="flex items-center gap-1.5 text-sm text-white/70">
            <MapPin size={14} className="text-cyan-200" />
            {session.venue}
          </span>
        )}
        {session?.faculty?.name && (
          <span className="flex items-center gap-1.5 text-sm text-white/70">
            <GraduationCap size={14} className="text-cyan-200" />
            {session.faculty.name}
          </span>
        )}
        {session?.slot && (
          <span className="flex items-center gap-1.5 text-sm text-white/70">
            <Clock size={14} className="text-cyan-200" />
            {session.slot}
          </span>
        )}
      </div>

      {/* Mode toggle */}
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => setMode("code")}
          className={`flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold uppercase tracking-[0.14em] transition ${
            mode === "code"
              ? "border-cyan-200/70 bg-cyan-200 text-black"
              : "border-white/14 bg-white/8 text-white/70 hover:border-cyan-200/50 hover:text-cyan-100"
          }`}
        >
          <KeyRound size={14} />
          Enter code
        </button>
        <button
          type="button"
          onClick={() => setMode("scan")}
          className={`flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold uppercase tracking-[0.14em] transition ${
            mode === "scan"
              ? "border-cyan-200/70 bg-cyan-200 text-black"
              : "border-white/14 bg-white/8 text-white/70 hover:border-cyan-200/50 hover:text-cyan-100"
          }`}
        >
          <QrCode size={14} />
          Scan QR
        </button>
      </div>

      {mode === "code" ? (
        <form onSubmit={handleCodeSubmit} className="mt-4 flex flex-wrap gap-3">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))}
            placeholder="6-DIGIT CODE"
            maxLength={6}
            className="w-44 rounded-lg border border-white/16 bg-black/40 px-4 py-2.5 text-center text-sm font-black uppercase tracking-[0.3em] text-white placeholder:text-white/30 focus:border-cyan-200/70 focus:outline-none"
          />
          <button
            type="submit"
            disabled={marking}
            className="flex items-center gap-2 rounded-lg border border-cyan-200/70 bg-cyan-200 px-5 py-2.5 text-xs font-bold uppercase tracking-[0.16em] text-black transition hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {marking ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            Mark present
          </button>
        </form>
      ) : (
        <div className="mt-4">
          {scanSupported ? (
            <div className="relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-lg border border-cyan-200/40 bg-black">
              <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
              {marking && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                  <Loader2 size={28} className="animate-spin text-cyan-200" />
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-white/64">
              QR scanning isn't supported in this browser. Please use "Enter code" instead.
            </p>
          )}
        </div>
      )}

      {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
    </div>
  );
}