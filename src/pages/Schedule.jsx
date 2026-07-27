import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Clock, GraduationCap, MapPin, Rocket, Sparkles } from "lucide-react";
import api from "../services/api.js"
import AttendancePanel from "../components/AttendancePanel.jsx"
import FacultyAttendanceControl from "../components/FacultyAttendanceControl.jsx"
import EventBg from "../assets/EventBg.webp"

// Today's real weekday name, e.g. "Wednesday" — used to auto-open today's
// tab if the student's batch (or the faculty member) has a class today.
const todayName = () =>
  new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long" })

const slotStart = (slot) => slot.split("-")[0]?.trim() || slot
const dayOrder = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

// Flattens a faculty member's raw nested schedule ({ day: { slot: { subject,
// venue, batches } } }, exactly what the admin panel writes) into the same
// { days, timeSlots, classes } shape the student view already uses — so
// both roles share one rendering path below.
const buildFacultyTimetable = (rawSchedule, facultyName, department) => {
  const classes = []
  const daySet = new Set()
  const slotSet = new Set()

  if (rawSchedule && typeof rawSchedule === "object" && !Array.isArray(rawSchedule)) {
    Object.keys(rawSchedule).forEach((day) => {
      const daySchedule = rawSchedule[day]
      if (!daySchedule || typeof daySchedule !== "object") return

      Object.keys(daySchedule).forEach((slot) => {
        const lecture = daySchedule[slot]
        if (!lecture || !lecture.subject) return

        daySet.add(day)
        slotSet.add(slot)
        classes.push({
          day,
          slot,
          subject: lecture.subject,
          venue: lecture.venue || "",
          batches: Array.isArray(lecture.batches) ? lecture.batches : [],
          faculty: facultyName,
          department: department || "",
        })
      })
    })
  }

  const timeSlots = Array.from(slotSet).sort((a, b) => slotStart(a).localeCompare(slotStart(b)))
  const days = Array.from(daySet).sort((a, b) => dayOrder.indexOf(a) - dayOrder.indexOf(b))

  return { days, timeSlots, classes }
}

export default function Schedule() {
  const [loading, setLoading] = useState(true)
  const [isFaculty, setIsFaculty] = useState(false)
  const [facultyMeta, setFacultyMeta] = useState({ name: "", department: "" })
  const [timetable, setTimetable] = useState({ batch: null, days: [], timeSlots: [], classes: [] })
  const [activeDay, setActiveDay] = useState("")

  useEffect(() => {
    let storedUser = null
    try {
      storedUser = JSON.parse(localStorage.getItem("user") || "null")
    } catch {
      storedUser = null
    }

    if (storedUser?.role === "faculty") {
      setIsFaculty(true)
      fetchFacultyTimetable()
    } else {
      fetchTimetable()
    }
  }, [])

  const fetchTimetable = async () => {
    try {
      // GET /api/bootcamp/my-timetable — the backend derives this live from
      // every faculty's timetable, filtered to this student's own batch.
      // There's no separate "student schedule" record to keep in sync; this
      // is the exact same source of truth the admin panel edits.
      const res = await api.get("/api/bootcamp/my-timetable")
      const data = {
        batch: res.data?.batch ?? null,
        days: Array.isArray(res.data?.days) ? res.data.days : [],
        timeSlots: Array.isArray(res.data?.timeSlots) ? res.data.timeSlots : [],
        classes: Array.isArray(res.data?.classes) ? res.data.classes : [],
      }
      setTimetable(data)
      setActiveDay(data.days.includes(todayName()) ? todayName() : (data.days[0] || ""))
    }
    catch (error) {
      console.log(error)
    }
    finally {
      setLoading(false)
    }
  }

  const fetchFacultyTimetable = async () => {
    try {
      // GET /api/faculty/profile — returns this faculty member's own raw
      // schedule (the exact same object the admin "Class Schedule" screen
      // writes to). We flatten it client-side into the same { days,
      // timeSlots, classes } shape the student view uses.
      const res = await api.get("/api/faculty/profile")
      const faculty = res.data?.faculty || {}
      const { days, timeSlots, classes } = buildFacultyTimetable(
        faculty.timetable?.schedule,
        faculty.name,
        faculty.department
      )
      setFacultyMeta({ name: faculty.name || "", department: faculty.department || "" })
      setTimetable({ batch: null, days, timeSlots, classes })
      setActiveDay(days.includes(todayName()) ? todayName() : (days[0] || ""))
    } catch (error) {
      console.log(error)
    } finally {
      setLoading(false)
    }
  }

  const slotStart = (slot) => slot.split("-")[0]?.trim() || slot

  const classesForDay = useMemo(() => {
    return timetable.classes
      .filter((item) => item.day === activeDay)
      .sort((a, b) => slotStart(a.slot).localeCompare(slotStart(b.slot)))
  }, [timetable.classes, activeDay])

  return (
    <section
      id="schedule"
      className="relative flex min-h-screen items-center overflow-hidden bg-cover bg-center px-4 py-16 text-white sm:px-6 sm:py-20 md:px-10 md:py-28"
      style={{ backgroundImage: `url(${EventBg})` }}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_10%,rgba(34,211,238,0.16),transparent_35%),linear-gradient(180deg,rgba(0,0,0,0.25),rgba(0,0,0,0.66),rgba(0,0,0,0.3))]" />
      <div
        className="pointer-events-none absolute left-0 right-0 top-0 h-[40vh]"
        style={{ background: 'linear-gradient(to bottom, #000 0%, #000 15%, transparent 100%)' }}
      />
      <div className="absolute bottom-0 left-0 right-0 h-32 bg-linear-to-t from-black to-transparent" />

      {/* Scattered stars, same generative approach as the login screen —
          ties the "stellar trails" branding into this page too. */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-70" aria-hidden="true">
        {Array.from({ length: 40 }, (_, i) => ({
          id: i,
          left: `${(i * 37.9) % 100}%`,
          top: `${(i * 53.3) % 100}%`,
          size: 1 + (i % 3),
        })).map((s) => (
          <span
            key={s.id}
            className="absolute rounded-full bg-white"
            style={{ left: s.left, top: s.top, width: s.size, height: s.size }}
          />
        ))}
      </div>

      <div className="relative z-10 mx-auto w-full max-w-5xl">
        <div className="mb-6 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.3em] text-cyan-100/70 sm:mb-8">
          <Rocket size={14} />
          Mission Timetable
        </div>

        <div className="mb-6 grid gap-4 sm:mb-8 sm:gap-6 md:mb-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-end">
          <div>
            <h2 className="text-3xl font-black uppercase tracking-[0.1em] sm:text-4xl sm:tracking-[0.12em] md:text-5xl xl:text-6xl">
              {isFaculty ? "Your Teaching Schedule" : "Your Schedule"}
            </h2>
          </div>

          <div className="w-full rounded-lg border border-cyan-200/35 bg-black/44 p-3.5 shadow-[0_0_34px_rgba(34,211,238,0.14)] backdrop-blur-2xl sm:p-4">
            <p className="mb-1 flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-cyan-100/80 sm:tracking-[0.28em]">
              <Sparkles size={16} />
              {isFaculty ? "Faculty" : "Batch"}
            </p>
            <p className="text-lg font-black uppercase tracking-[0.1em] text-white">
              {isFaculty ? (facultyMeta.name || "—") : (timetable.batch || "—")}
            </p>
          </div>
        </div>

        {/* Live attendance check-in — polls /api/attendance/active for a
            currently running class open to this student's batch, and lets
            them mark themselves present via QR scan or the 6-digit code,
            both verified against the real GPS-geofenced /mark endpoint.
            Faculty don't check in — they run the sessions from each class
            card below instead. */}
        {!isFaculty && <AttendancePanel />}

        {loading ? (
          <div className="rounded-lg border border-white/12 bg-black/44 p-10 text-center text-sm uppercase tracking-[0.25em] text-white/50 backdrop-blur-2xl sm:text-base sm:tracking-[0.35em]">
            Charting your orbit
          </div>
        ) : !isFaculty && !timetable.batch ? (
          <div className="rounded-lg border border-white/12 bg-black/44 p-8 text-center backdrop-blur-2xl sm:p-10">
            <GraduationCap size={32} className="mx-auto text-white/40" />
            <p className="mt-4 text-sm text-white/64 sm:text-base">
              You haven't been assigned a batch yet — your schedule will appear here once you are.
            </p>
          </div>
        ) : isFaculty && !timetable.days.length ? (
          <div className="rounded-lg border border-white/12 bg-black/44 p-8 text-center backdrop-blur-2xl sm:p-10">
            <GraduationCap size={32} className="mx-auto text-white/40" />
            <p className="mt-4 text-sm text-white/64 sm:text-base">
              No classes have been assigned to your timetable yet — check back once admin sets it up.
            </p>
          </div>
        ) : (
          <>
            {/* Day selector — same pill-card language as the "Choose Date"
                filter panel on the Events screen. */}
            <div className="mb-6 flex gap-2.5 overflow-x-auto pb-1 sm:mb-8 sm:gap-3">
              {timetable.days.map((day) => (
                <button
                  key={day}
                  onClick={() => setActiveDay(day)}
                  className={`shrink-0 rounded-full border px-4 py-2.5 text-xs font-bold uppercase tracking-[0.16em] transition sm:px-5 sm:py-3 sm:tracking-[0.2em] ${activeDay === day
                    ? "border-cyan-200/70 bg-cyan-200 text-black shadow-[0_0_24px_rgba(34,211,238,0.4)]"
                    : "border-white/14 bg-white/8 text-white/70 hover:border-cyan-200/50 hover:text-cyan-100"
                    }`}
                >
                  {day}
                  {day === todayName() && (
                    <span className={`ml-2 ${activeDay === day ? "text-black/60" : "text-cyan-200/70"}`}>•today</span>
                  )}
                </button>
              ))}
            </div>

            {classesForDay.length ? (
              // The "orbit timeline" — a vertical glowing rail with each
              // class as a node, distinct from the Events carousel but
              // built from the same card/border/glow vocabulary.
              <div className="relative pl-8 sm:pl-10">
                <div className="absolute left-[11px] top-2 bottom-2 w-px bg-linear-to-b from-cyan-200/70 via-cyan-200/25 to-transparent sm:left-[13px]" />

                <div className="flex flex-col gap-5 sm:gap-6">
                  {classesForDay.map((item, index) => (
                    <div key={`${item.day}-${item.slot}-${index}`} className="relative">
                      <span className="absolute -left-8 top-5 flex h-6 w-6 items-center justify-center rounded-full border border-cyan-200/70 bg-black/70 shadow-[0_0_16px_rgba(34,211,238,0.5)] sm:-left-10">
                        <span className="h-2 w-2 rounded-full bg-cyan-200" />
                      </span>

                      <article className="rounded-lg border border-cyan-200/30 bg-black/50 p-5 backdrop-blur-2xl transition hover:border-cyan-200/60 sm:p-6">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-amber-200">
                            <Clock size={14} />
                            {item.slot}
                          </span>
                          {item.department && (
                            <span className="rounded-full border border-white/14 bg-white/8 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-cyan-100">
                              {item.department}
                            </span>
                          )}
                        </div>

                        <h3 className="mt-3 text-xl font-black uppercase leading-tight tracking-[0.04em] text-white sm:text-2xl">
                          {item.subject}
                        </h3>

                        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/76">
                          {item.venue && (
                            <span className="flex items-center gap-2">
                              <MapPin size={16} className="shrink-0 text-cyan-200" />
                              {item.venue}
                            </span>
                          )}
                          {!isFaculty && item.faculty && (
                            <span className="flex items-center gap-2">
                              <GraduationCap size={16} className="shrink-0 text-cyan-200" />
                              {item.faculty}
                            </span>
                          )}
                          {isFaculty && item.batches?.length > 0 && (
                            <span className="flex items-center gap-2">
                              <GraduationCap size={16} className="shrink-0 text-cyan-200" />
                              {item.batches.join(", ")}
                            </span>
                          )}
                        </div>

                        {/* Faculty-only: start a live attendance session for
                            this exact class, or open the one already running
                            / already run today, straight from the card. */}
                        {isFaculty && <FacultyAttendanceControl classItem={item} />}
                      </article>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-white/12 bg-black/44 p-8 text-center text-sm text-white/64 backdrop-blur-2xl sm:p-10 sm:text-base">
                No classes scheduled for {activeDay || "this day"}.
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}