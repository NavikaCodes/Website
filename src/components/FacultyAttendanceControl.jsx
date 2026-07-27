import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  Radio,
  Play,
  Square,
  Loader2,
  Users,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Search,
  UserPlus,
  KeyRound,
} from "lucide-react";
import api from "../services/api.js";

// How often we re-check for an already-running session on this exact
// day+slot before the professor has opened this card at all.
const CHECK_MS = 20000;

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

export default function FacultyAttendanceControl({ classItem }) {
  const { day, slot, subject, venue, batches } = classItem;

  const [phase, setPhase] = useState("checking"); // checking | idle | starting | active | ended
  const [session, setSession] = useState(null);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);

  const [rotating, setRotating] = useState(null); // { code, qrValue, rotateSeconds, expiresAt }
  const [live, setLive] = useState(null); // { presentCount, flaggedCount, totalMarked }
  const [presentList, setPresentList] = useState([]);
  const [showPresentList, setShowPresentList] = useState(false);

  // Flagged / rejected scans awaiting the professor's review
  const [flaggedList, setFlaggedList] = useState([]);
  const [showFlagged, setShowFlagged] = useState(false);
  const [flaggedLoading, setFlaggedLoading] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);

  // Manual "mark present" roster search
  const [roster, setRoster] = useState([]);
  const [rosterQuery, setRosterQuery] = useState("");
  const [showRoster, setShowRoster] = useState(false);
  const [markingId, setMarkingId] = useState(null);

  const pollRef = useRef(null);
  const rotateRef = useRef(null);

  // ---- Check whether a session for this exact day+slot already exists today ----
  const checkToday = useCallback(async () => {
    try {
      const res = await api.get("/api/attendance/session/today", { params: { day, slot } });
      const found = res.data?.session || null;
      if (found) {
        setSession(found);
        setPhase(found.status === "ended" ? "ended" : "active");
        setExpanded(found.status === "active");
      } else {
        setPhase("idle");
      }
    } catch (err) {
      console.log(err);
      setPhase((prev) => (prev === "checking" ? "idle" : prev));
    }
  }, [day, slot]);

  useEffect(() => {
    checkToday();
  }, [checkToday]);

  // ---- Start a new session ----
  const startSession = async () => {
    setError("");
    setPhase("starting");
    try {
      const gps = await getPosition();
      const res = await api.post("/api/attendance/session/start", {
        subject,
        venue,
        day,
        slot,
        batches: Array.isArray(batches) ? batches : [],
        professorLocation: { lat: gps.lat, lng: gps.lng },
        professorAccuracy: gps.accuracy,
        radiusMeters: 30,
      });
      setSession(res.data.session);
      setPhase("active");
      setExpanded(true);
    } catch (err) {
      setError(err?.response?.data?.error || err.message || "Couldn't start the session. Please try again.");
      setPhase("idle");
    }
  };

  // ---- End the current session ----
  const endSession = async () => {
    if (!session?._id) return;
    setError("");
    try {
      const res = await api.post(`/api/attendance/session/${session._id}/end`);
      setSession(res.data.session);
      setPhase("ended");
    } catch (err) {
      setError(err?.response?.data?.error || err.message || "Couldn't end the session.");
    }
  };

  // ---- Live polling: rotating code + counts while active & expanded ----
  const fetchLive = useCallback(async () => {
    if (!session?._id) return;
    try {
      const [liveRes, presentRes] = await Promise.all([
        api.get(`/api/attendance/session/${session._id}/live`),
        api.get(`/api/attendance/session/${session._id}/present`),
      ]);
      setLive(liveRes.data);
      setPresentList(presentRes.data?.records || []);
    } catch (err) {
      console.log(err);
    }
  }, [session?._id]);

  const fetchRotating = useCallback(async () => {
    if (!session?._id) return;
    try {
      const res = await api.get(`/api/attendance/session/${session._id}/rotating-code`);
      setRotating(res.data);
    } catch (err) {
      console.log(err);
    }
  }, [session?._id]);

  useEffect(() => {
    if (phase !== "active" || !expanded || !session?._id) return;
    fetchLive();
    fetchRotating();
    pollRef.current = setInterval(fetchLive, 5000);
    rotateRef.current = setInterval(fetchRotating, 7000);
    return () => {
      clearInterval(pollRef.current);
      clearInterval(rotateRef.current);
    };
  }, [phase, expanded, session?._id, fetchLive, fetchRotating]);

  // ---- Flagged / rejected records (needs the professor's review) ----
  const loadFlagged = async () => {
    if (!session?._id) return;
    setFlaggedLoading(true);
    try {
      const res = await api.get(`/api/attendance/session/${session._id}/flagged`);
      setFlaggedList(res.data?.records || []);
    } catch (err) {
      setError(err?.response?.data?.error || err.message || "Couldn't load flagged students.");
    } finally {
      setFlaggedLoading(false);
    }
  };

  const reviewRecord = async (recordId, finalStatus) => {
    if (!session?._id) return;
    setReviewingId(recordId);
    try {
      await api.post(`/api/attendance/session/${session._id}/review`, { recordId, finalStatus });
      setFlaggedList((prev) => prev.filter((r) => r._id !== recordId));
      fetchLive();
    } catch (err) {
      setError(err?.response?.data?.error || err.message || "Couldn't review that record.");
    } finally {
      setReviewingId(null);
    }
  };

  // ---- Roster (manual mark) ----
  const loadRoster = async () => {
    if (!session?._id) return;
    try {
      const res = await api.get(`/api/attendance/session/${session._id}/roster`);
      setRoster(res.data?.students || []);
      setShowRoster(true);
    } catch (err) {
      setError(err?.response?.data?.error || err.message || "Couldn't load the roster.");
    }
  };

  const markManual = async (studentId) => {
    if (!session?._id) return;
    setMarkingId(studentId);
    try {
      await api.post(`/api/attendance/session/${session._id}/mark-manual`, { studentId });
      setRoster((prev) => prev.map((s) => (s._id === studentId ? { ...s, status: "present", markedManually: true } : s)));
      fetchLive();
    } catch (err) {
      setError(err?.response?.data?.error || err.message || "Couldn't mark that student present.");
    } finally {
      setMarkingId(null);
    }
  };

  const filteredRoster = roster.filter((s) => {
    const q = rosterQuery.trim().toLowerCase();
    if (!q) return true;
    return s.name?.toLowerCase().includes(q) || s.rollNo?.toLowerCase?.().includes(q);
  });

  // ---- Render ----
  if (phase === "checking") {
    return (
      <div className="mt-4 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-white/40">
        <Loader2 size={14} className="animate-spin" />
        Checking session status
      </div>
    );
  }

  if (phase === "idle" || phase === "starting") {
    return (
      <div className="mt-4">
        <button
          type="button"
          onClick={startSession}
          disabled={phase === "starting"}
          className="flex items-center gap-2 rounded-lg border border-emerald-300/60 bg-emerald-400/90 px-5 py-2.5 text-xs font-bold uppercase tracking-[0.16em] text-black transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {phase === "starting" ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
          {phase === "starting" ? "Getting your location…" : "Start attendance"}
        </button>
        {error && <p className="mt-2 text-sm text-rose-300">{error}</p>}
      </div>
    );
  }

  // active or ended
  const isActive = phase === "active";

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className={`flex items-center gap-2 rounded-lg border px-5 py-2.5 text-xs font-bold uppercase tracking-[0.16em] transition ${
          isActive
            ? "border-cyan-200/70 bg-cyan-200 text-black hover:bg-cyan-100"
            : "border-white/20 bg-white/10 text-white/80 hover:border-white/40"
        }`}
      >
        {isActive ? <Radio size={14} className="animate-pulse" /> : <CheckCircle2 size={14} />}
        {isActive ? "View / manage attendance" : "View attendance (ended)"}
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {error && <p className="mt-2 text-sm text-rose-300">{error}</p>}

      {expanded && (
        <div className="mt-4 rounded-lg border border-cyan-200/30 bg-black/60 p-4 backdrop-blur-2xl sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-white/70">
              <Users size={14} className="text-cyan-200" />
              {live ? `${live.presentCount} present` : "—"}
              {live?.flaggedCount > 0 && (
                <span className="flex items-center gap-1 text-amber-200">
                  <AlertTriangle size={12} />
                  {live.flaggedCount} flagged
                </span>
              )}
            </div>

            {isActive && (
              <button
                type="button"
                onClick={endSession}
                className="flex items-center gap-1.5 rounded-full border border-rose-300/50 bg-rose-500/15 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-rose-200 transition hover:bg-rose-500/25"
              >
                <Square size={12} />
                End session
              </button>
            )}
          </div>

          {isActive && rotating && (
            <div className="mt-4 flex flex-col items-center gap-3 rounded-lg border border-white/10 bg-white/5 p-4 sm:flex-row sm:items-center sm:justify-center sm:gap-6">
              <div className="rounded-lg bg-white p-2">
                <QRCodeCanvas value={rotating.qrValue} size={140} />
              </div>
              <div className="text-center sm:text-left">
                <p className="flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-cyan-100 sm:justify-start">
                  <KeyRound size={14} />
                  Code
                </p>
                <p className="mt-1 text-3xl font-black tracking-[0.3em] text-white">{rotating.code}</p>
                <p className="mt-1 text-[11px] uppercase tracking-[0.14em] text-white/40">
                  Refreshes every {rotating.rotateSeconds}s
                </p>
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setShowPresentList((v) => !v)}
              className="rounded-full border border-white/16 bg-white/8 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-white/70 transition hover:border-cyan-200/50 hover:text-cyan-100"
            >
              {showPresentList ? "Hide" : "View"} present list
            </button>
            {isActive && (
              <button
                type="button"
                onClick={loadRoster}
                className="flex items-center gap-1.5 rounded-full border border-white/16 bg-white/8 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-white/70 transition hover:border-cyan-200/50 hover:text-cyan-100"
              >
                <UserPlus size={12} />
                Mark a student manually
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const next = !showFlagged;
                setShowFlagged(next);
                if (next) loadFlagged();
              }}
              className="flex items-center gap-1.5 rounded-full border border-amber-200/30 bg-amber-500/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-amber-200 transition hover:bg-amber-500/20"
            >
              <AlertTriangle size={12} />
              {showFlagged ? "Hide" : "View"} flagged students
              {live?.flaggedCount > 0 && !showFlagged && (
                <span className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[10px] text-black">{live.flaggedCount}</span>
              )}
            </button>
          </div>

          {showPresentList && (
            <div className="mt-3 max-h-56 overflow-y-auto rounded-lg border border-white/10">
              {presentList.length ? (
                presentList.map((r) => (
                  <div
                    key={r._id}
                    className="flex items-center justify-between border-b border-white/8 px-3 py-2 text-sm text-white/80 last:border-b-0"
                  >
                    <span>{r.student?.name} <span className="text-white/40">· {r.student?.rollNo}</span></span>
                    {r.markedManually && <span className="text-[10px] uppercase tracking-[0.12em] text-amber-200">manual</span>}
                  </div>
                ))
              ) : (
                <p className="px-3 py-3 text-sm text-white/50">No one has marked present yet.</p>
              )}
            </div>
          )}

          {showFlagged && (
            <div className="mt-3 max-h-56 overflow-y-auto rounded-lg border border-amber-200/20">
              {flaggedLoading ? (
                <p className="flex items-center gap-2 px-3 py-3 text-sm text-white/50">
                  <Loader2 size={14} className="animate-spin" />
                  Loading flagged scans
                </p>
              ) : flaggedList.length ? (
                flaggedList.map((r) => (
                  <div
                    key={r._id}
                    className="flex items-center justify-between gap-3 border-b border-white/8 px-3 py-2.5 text-sm text-white/80 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate">
                        {r.student?.name} <span className="text-white/40">· {r.student?.rollNo}</span>
                      </p>
                      <p className="text-[10px] uppercase tracking-[0.12em] text-amber-200/80">
                        {r.status === "rejected" ? "rejected — outside geofence" : "flagged for review"}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        onClick={() => reviewRecord(r._id, "present")}
                        disabled={reviewingId === r._id}
                        className="flex items-center gap-1 rounded-full border border-emerald-300/50 bg-emerald-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        <CheckCircle2 size={12} />
                        Present
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewRecord(r._id, "absent")}
                        disabled={reviewingId === r._id}
                        className="flex items-center gap-1 rounded-full border border-rose-300/50 bg-rose-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                      >
                        <XCircle size={12} />
                        Absent
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="px-3 py-3 text-sm text-white/50">No flagged scans to review.</p>
              )}
            </div>
          )}

          {showRoster && (
            <div className="mt-3 rounded-lg border border-white/10 p-3">
              <div className="flex items-center gap-2 rounded-lg border border-white/14 bg-black/40 px-3 py-2">
                <Search size={14} className="text-white/40" />
                <input
                  value={rosterQuery}
                  onChange={(e) => setRosterQuery(e.target.value)}
                  placeholder="Search by name or roll no."
                  className="w-full bg-transparent text-sm text-white placeholder:text-white/30 focus:outline-none"
                />
              </div>
              <div className="mt-2 max-h-56 overflow-y-auto">
                {filteredRoster.map((s) => (
                  <div
                    key={s._id}
                    className="flex items-center justify-between border-b border-white/8 px-1 py-2 text-sm text-white/80 last:border-b-0"
                  >
                    <span>{s.name} <span className="text-white/40">· {s.rollNo}</span></span>
                    {s.status === "present" ? (
                      <span className="text-[11px] uppercase tracking-[0.12em] text-emerald-300">present</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => markManual(s._id)}
                        disabled={markingId === s._id}
                        className="rounded-full border border-cyan-200/50 bg-cyan-200/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-cyan-100 transition hover:bg-cyan-200/20 disabled:opacity-50"
                      >
                        {markingId === s._id ? "…" : "Mark present"}
                      </button>
                    )}
                  </div>
                ))}
                {!filteredRoster.length && (
                  <p className="px-1 py-3 text-sm text-white/50">No students match.</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}