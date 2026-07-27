import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, MapPin, Ticket } from "lucide-react";
import api from "../services/api.js"
import EventBg from "../assets/EventBg.webp"
import QRCode from "react-qr-code"

const formatDateKey = (date) => new Date(date).toISOString().slice(0, 10)

const formatDate = (date, options) =>
  new Date(date).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    ...options,
  })

// Same idea as formatDate, but includes a time — used for "scanned at ..."
const formatDateTime = (date) =>
  new Date(date).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })

export default function Events() {
  const [events, setEvents] = useState([]);
  const [selectedDate, setSelectedDate] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const user = JSON.parse(localStorage.getItem("user") || "{}")
  const isFaculty = user?.role === "faculty"

  useEffect(() => {
    fetchEvents();
    // Faculty accounts can't book tickets, so there's nothing to fetch here
    // for them — skip it to avoid a pointless 401/403 from authStudent.
    if (!isFaculty) fetchBookedTickets()
  }, [])

  // Books a ticket for an event. `slot` only matters for events that have
  // slotCount > 0 (see event.slotCount below) — for a plain event it's
  // left as 0, which is exactly what the backend expects for "no slots".
  const bookTicket = async (eventId, slot = 0) => {
    try {
      const res = await api.post("/api/tickets/register", {
        eventId,
        slot,
      })

      const ticket = res.data.ticket;

      setBookedTickets((prev) => {
        const updated = new Set(prev)
        updated.add(eventId.toString())
        return updated
      })

      setTickets((prev) => ({
        ...prev,
        [eventId.toString()]: ticket,
      }))

      setFlipped(eventId.toString())

    } catch (error) {
      // The backend's authStudent middleware returns 401 if there's no
      // token yet (i.e. not logged in) — surface that distinctly so it's
      // obvious what to do, instead of a generic ticket-booking error.
      if (error?.response?.status === 401) {
        alert("Please log in again to book a ticket.")
        return
      }
      alert(error?.response?.data?.error || "Ticket booking failed")
    }
  }

  const fetchEvents = async () => {
    try {
      const res = await api.get("/api/events")
      // GET /api/events returns { count, events }, not a bare array.
      setEvents(Array.isArray(res.data?.events) ? res.data.events : [])
    }
    catch (error) {
      console.log(error)
    }
    finally {
      setLoading(false)
    }
  }

  const displayEvents = events

  const dateOptions = useMemo(() => {
    const uniqueDates = [...new Set(displayEvents.map((event) => formatDateKey(event.date)))]
    return uniqueDates.sort((a, b) => new Date(a) - new Date(b))
  }, [displayEvents])

  const filteredEvents = useMemo(() => {
    if (!selectedDate) return displayEvents
    return displayEvents.filter((event) => formatDateKey(event.date) === selectedDate);
  }, [displayEvents, selectedDate])

  useEffect(() => {
    setActiveIndex(0)
  }, [selectedDate, events.length])

  const move = (direction) => {
    if (!filteredEvents.length) return
    setActiveIndex((current) => (current + direction + filteredEvents.length) % filteredEvents.length);
  }

  const visibleEvents = useMemo(() => {
    if (!filteredEvents.length)
      return [];
    if (filteredEvents.length === 1)
      return [filteredEvents[0]];

    const previous = (activeIndex - 1 + filteredEvents.length) % filteredEvents.length
    const next = (activeIndex + 1) % filteredEvents.length;
    return [filteredEvents[previous], filteredEvents[activeIndex], filteredEvents[next]]
  }, [activeIndex, filteredEvents])

  const [bookedTickets, setBookedTickets] = useState(new Set())
  const navigate = useNavigate();

  const fetchBookedTickets = async () => {
    try {
      // GET /api/tickets/my-tickets — identifies the student from the JWT
      // (via the interceptor in services/api.js), no id in the URL.
      const res = await api.get(`/api/tickets/my-tickets`)

      const booked = new Set()
      const ticketMap = {}
      const ticketsList = Array.isArray(res.data?.tickets) ? res.data.tickets : []

      ticketsList.forEach((ticket) => {
        // The backend populates `event` (not `eventId`) on each ticket.
        const eventId =
          typeof ticket.event === "object"
            ? ticket.event._id.toString()
            : ticket.event.toString()

        booked.add(eventId)
        ticketMap[eventId] = ticket
      })

      setBookedTickets(booked)
      setTickets(ticketMap)
    }
    catch (error) {
      console.log(error)
    }
  }

  // Opens (or closes) the ticket view. Ticket data was only fetched once
  // on page load, so if the admin scanned it in the meantime, that stale
  // snapshot would still say "valid" — refetch right before showing it so
  // the scanned/used state is always current.
  const openTicket = async (eventId) => {
    if (flipped === eventId) {
      setFlipped(null)
      return
    }
    await fetchBookedTickets()
    setFlipped(eventId)
  }

  const [flipped, setFlipped] = useState(null)

  const [tickets, setTickets] = useState({})

  return (
    <section
      id="events"
      className="relative flex min-h-screen items-center overflow-hidden bg-cover bg-center px-4 py-16 text-white sm:px-6 sm:py-20 md:px-10 md:py-28"
      style={{ backgroundImage: `url(${EventBg})` }}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(34,211,238,0.18),transparent_30%),linear-gradient(180deg,rgba(0,0,0,0.22),rgba(0,0,0,0.64),rgba(0,0,0,0.29))]" />
      <div
        className="pointer-events-none absolute left-0 right-0 top-0 h-[40vh]"
        style={{ background: 'linear-gradient(to bottom, #000 0%, #000 15%, transparent 100%)' }}
      />
      <div className="absolute bottom-0 left-0 right-0 h-32 bg-linear-to-t from-black to-transparent" />

      <div className="relative z-10 mx-auto w-full max-w-7xl">
        <div className="mb-6 grid gap-4 sm:mb-8 sm:gap-6 md:mb-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-end">
          <div>
            <h2 className="mt-2 text-3xl font-black uppercase tracking-[0.1em] sm:mt-4 sm:text-4xl sm:tracking-[0.12em] md:text-5xl xl:text-6xl">
              Book Your Tickets
            </h2>
          </div>

          <div className="w-full rounded-lg border border-cyan-200/35 bg-black/44 p-3.5 shadow-[0_0_34px_rgba(34,211,238,0.14)] backdrop-blur-2xl sm:p-4">
            <label className="mb-2.5 flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-cyan-100/80 sm:mb-3 sm:tracking-[0.28em]">
              <CalendarDays size={16} />
              Choose Date
            </label>
            <div className="flex gap-3">
              <input
                type="date"
                value={selectedDate}
                min={dateOptions[0] || undefined}
                max={dateOptions[dateOptions.length - 1] || undefined}
                onChange={(event) => setSelectedDate(event.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-white/14 bg-white/10 px-3 py-2.5 text-sm font-bold uppercase tracking-[0.12em] text-white outline-none [color-scheme:dark] focus:border-cyan-200 sm:px-4 sm:py-3"
              />
              
            </div>
            {selectedDate && (
              <p className="mt-2.5 text-xs uppercase tracking-[0.2em] text-white/45 sm:mt-3">
                Showing {formatDate(selectedDate, { day: "2-digit", month: "long", year: "numeric" })}
              </p>
            )}
          </div>
        </div>

        <div className="relative">
          <button onClick={() => move(-1)} className="absolute left-0 top-1/2 z-20 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur-xl transition hover:border-cyan-200 hover:text-cyan-200 md:flex" aria-label="Previous event">
            <ArrowLeft size={20} />
          </button>
          <button onClick={() => move(1)} className="absolute right-0 top-1/2 z-20 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur-xl transition hover:border-cyan-200 hover:text-cyan-200 md:flex" aria-label="Next event">
            <ArrowRight size={20} />
          </button>

          <div className="grid min-h-[400px] items-center gap-4 sm:gap-5 md:min-h-130 md:grid-cols-3 md:px-16">
            {loading ? (
              <div className="col-span-full text-center text-sm uppercase tracking-[0.25em] text-white/50 sm:tracking-[0.35em]">
                Loading events
              </div>
            ) : filteredEvents.length ? (
              visibleEvents.map((event, index) => {
                const isCenter = index === 1 || visibleEvents.length === 1;
                const hasSlots = event.slotCount > 0;
                const isBooked = bookedTickets.has(event._id.toString());
                const ticketData = tickets[event._id.toString()];
                const isUsed = ticketData?.status === "used";
                return (
                  <article
                    key={`${event._id}-${index}`}
                    className={`relative overflow-hidden rounded-lg border p-5 backdrop-blur-2xl transition-all duration-500 sm:p-6 ${isCenter
                      ? "min-h-[400px] scale-100 border-cyan-200/70 bg-black/58 shadow-[0_0_58px_rgba(34,211,238,0.28)] md:min-h-130 md:scale-105"
                      : "hidden min-h-102.5 scale-95 border-white/12 bg-black/36 opacity-72 shadow-[0_22px_60px_rgba(0,0,0,0.35)] md:block"
                      }`}>
                    <div className="absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-cyan-200 to-transparent" />



                    {flipped !== event._id && (
                      <>
                        <div className="flex items-start justify-between gap-4">
                          {/* Event schema has no "tag" field — status (live/upcoming/past)
                              is the real, always-present signal, so that's shown instead. */}
                          <span className="rounded-full border border-white/14 bg-white/8 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-100 sm:py-2 sm:tracking-[0.24em]">
                            {event.status || "Live"}
                          </span>
                          <span className="text-xs tracking-[0.32em] text-white/38">
                            {String((filteredEvents.indexOf(event) + 1) || 1).padStart(2, "0")}
                          </span>
                        </div>

                        {/* Event schema field is "name", not "title" */}
                        <h3 className="mt-6 text-2xl font-black uppercase leading-tight tracking-[0.06em] text-white sm:mt-8 sm:text-3xl sm:tracking-[0.08em] md:mt-10">
                          {event.name}
                        </h3>
                        {/* No "description" field on the backend — showing the
                            organizing club instead, which does exist. */}
                        {event.club && (
                          <p className="mt-3 text-sm leading-6 text-white/66 sm:mt-4 sm:leading-7 md:mt-5 md:min-h-21">
                            Hosted by {event.club}
                          </p>
                        )}

                        <div className="mt-5 grid gap-2.5 sm:mt-6 sm:gap-3 md:mt-8">
                          <div className="flex items-center gap-3 text-sm text-white/76">
                            <CalendarDays size={16} className="shrink-0 text-amber-200 sm:size-[17px]" />
                            {formatDate(event.date, {
                              weekday: "short",
                              day: "2-digit",
                              month: "long",
                              year: "numeric",
                            })}
                          </div>
                          <div className="flex items-center gap-3 text-sm text-white/76">
                            <MapPin size={16} className="shrink-0 text-cyan-200 sm:size-[17px]" />
                            {event.venue}
                          </div>
                        </div>

                        {isFaculty ? (
                          // Faculty can see events but can't book tickets —
                          // no booking/slot controls for this role at all.
                          <div className="mt-6 flex w-full items-center justify-center gap-2 rounded-full border border-white/14 bg-white/5 px-5 py-3.5 text-xs font-bold uppercase tracking-[0.16em] text-white/45 sm:mt-8 sm:py-4 sm:tracking-[0.2em] md:mt-10">
                            <Ticket size={16} className="text-white/30" />
                            Booking available for only students
                          </div>
                        ) : isBooked ? (
                          <button
                            onClick={() => openTicket(event._id)}
                            className={`mt-6 inline-flex w-full items-center justify-center gap-3 rounded-full border px-5 py-3.5 text-sm font-black uppercase tracking-[0.18em] transition sm:mt-8 sm:py-4 sm:tracking-[0.22em] md:mt-10 ${isUsed
                              ? "border-white/20 bg-white/10 text-white/70 hover:border-white/40"
                              : "border-cyan-200/60 bg-cyan-200 text-black shadow-[0_0_30px_rgba(34,211,238,0.38)] hover:-translate-y-1 hover:shadow-[0_0_48px_rgba(34,211,238,0.58)]"
                              }`}
                          >
                            {isUsed ? <CheckCircle2 size={18} /> : <Ticket size={18} />}
                            {isUsed ? "Ticket Used" : "View Ticket"}
                          </button>
                        ) : hasSlots ? (
                          // Slotted event: the backend requires one of these
                          // slot numbers, and only accepts booking a slot
                          // whose own status is "live".
                          <div className="mt-6 grid grid-cols-2 gap-2 sm:mt-8 sm:grid-cols-3 md:mt-10">
                            {event.slots.map((slot) => (
                              <button
                                key={slot.number}
                                type="button"
                                disabled={slot.status !== "live"}
                                onClick={() => bookTicket(event._id, slot.number)}
                                className="flex flex-col items-center gap-1 rounded-lg border border-cyan-200/40 bg-white/5 px-2 py-2.5 text-xs font-bold uppercase tracking-[0.14em] text-white transition hover:border-cyan-200 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-cyan-200/40 sm:py-3"
                              >
                                <span>Slot {slot.number}</span>
                                <span className="text-[10px] font-normal normal-case text-white/60">
                                  {slot.status}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <button onClick={() => bookTicket(event._id)} className="mt-6 inline-flex w-full items-center justify-center gap-3 rounded-full border border-cyan-200/60 bg-cyan-200 px-5 py-3.5 text-sm font-black uppercase tracking-[0.18em] text-black shadow-[0_0_30px_rgba(34,211,238,0.38)] transition hover:-translate-y-1 hover:shadow-[0_0_48px_rgba(34,211,238,0.58)] sm:mt-8 sm:py-4 sm:tracking-[0.22em] md:mt-10">
                            <Ticket size={18} />
                            Book Ticket
                          </button>
                        )}
                      </>
                    )}

                    {flipped === event._id && (
                      <div className="flex h-full flex-col items-center justify-center px-2 text-center">

                        {isUsed ? (
                          // Already scanned by admin — no QR code shown, since
                          // it's a used, one-time code at this point.
                          <>
                            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/25 bg-white/8 sm:h-20 sm:w-20">
                              <CheckCircle2 size={36} className="text-white/70" />
                            </div>

                            <h2 className="mt-5 text-xl font-bold tracking-[0.14em] text-white/85 sm:mt-6 sm:text-2xl sm:tracking-[0.18em]">
                              TICKET ALREADY SCANNED
                            </h2>

                            {ticketData?.scannedAt && (
                              <p className="mt-3 text-sm text-white/55 sm:text-base">
                                Checked in on {formatDateTime(ticketData.scannedAt)}
                              </p>
                            )}

                            <p className="mt-5 text-base font-semibold text-white sm:mt-6 sm:text-lg">
                              {event.name}
                            </p>

                            <p className="mt-4 text-sm text-white/50 sm:mt-5 sm:text-base">
                              Ticket ID
                            </p>

                            <p className="break-all font-mono text-xs text-white/50 sm:text-sm">
                              {ticketData?.qrToken}
                            </p>
                          </>
                        ) : (
                          <>
                            <h2 className="text-xl font-bold tracking-[0.16em] text-cyan-300 sm:text-2xl sm:tracking-[0.2em]">
                              YOUR TICKET
                            </h2>

                            <div className="mt-6 rounded-2xl bg-white p-3 shadow-[0_0_40px_rgba(34,211,238,0.35)] sm:mt-8 sm:p-4">
                              <div className="rounded-xl bg-white p-3 sm:p-4">
                                {/* The QR code should encode qrToken — that's the
                                    value the admin's scan endpoint looks up. */}
                                <QRCode
                                  value={ticketData?.qrToken || ""}
                                  size={180}
                                  className="h-auto max-w-full sm:!h-[220px] sm:!w-[220px]"
                                />
                              </div>
                            </div>

                            <p className="mt-5 text-base font-semibold text-white sm:mt-6 sm:text-lg">
                              {event.name}
                            </p>

                            {/* Student model field is "name", not "username" */}
                            <p className="mt-2 text-sm text-white/60 sm:text-base">
                              {user?.name}
                            </p>

                            <p className="mt-4 text-sm text-white/70 sm:mt-5 sm:text-base">
                              Ticket ID
                            </p>

                            <p className="break-all font-mono text-xs text-cyan-300 sm:text-sm">
                              {ticketData?.qrToken}
                            </p>
                          </>
                        )}

                        <button onClick={() => setFlipped(null)} className="mt-6 rounded-full border border-cyan-300 px-6 py-2.5 text-sm text-cyan-300 transition hover:bg-cyan-300 hover:text-black sm:mt-8 sm:py-3 sm:text-base">
                          Back
                        </button>

                      </div>
                    )}

                  </article>
                )
              })
            ) : (
              <div className="col-span-full rounded-lg border border-white/12 bg-black/44 p-8 text-center text-sm text-white/64 backdrop-blur-2xl sm:p-10 sm:text-base">
                No events found for this date.
              </div>
            )}
          </div>

          {filteredEvents.length > 1 && (
            <div className="mt-5 flex items-center justify-center gap-4 sm:mt-6 md:hidden">
              <button onClick={() => move(-1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-white/8 active:bg-white/16" aria-label="Previous event">
                <ArrowLeft size={20} />
              </button>
              <span className="min-w-14 text-center text-xs font-bold uppercase tracking-[0.18em] text-white/55">
                {activeIndex + 1} / {filteredEvents.length}
              </span>
              <button onClick={() => move(1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-white/8 active:bg-white/16" aria-label="Next event">
                <ArrowRight size={20} />
              </button>
            </div>
          )}
        </div>
      </div>

    </section>
  )
}