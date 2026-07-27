import { useEffect, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { CheckCircle2 } from "lucide-react";
import api from "../services/api.js"
import EventBg from "../assets/EventBg.webp";

// Matches the formatting used elsewhere in the app for "scanned at ..." times.
const formatDateTime = (date) =>
  new Date(date).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })

export default function MyTickets() {
    const [tickets, setTickets] = useState([]);

    useEffect(() => {
        fetchTickets();
    }, []);

    const fetchTickets = async () => {
        try {
            // GET /api/tickets/my-tickets identifies the student from the JWT
            // (attached automatically by the interceptor in services/api.js),
            // so no user id is needed in the URL.
            const res = await api.get(`/api/tickets/my-tickets`);
            setTickets(Array.isArray(res.data?.tickets) ? res.data.tickets : []);
        }
        catch (error) {
            console.log(error);
        }
    }

    return (
        <main className="min-h-screen bg-cover bg-center px-5 py-32 text-white md:px-10" style={{ backgroundImage: `url(${EventBg})` }}>
            <div className="fixed inset-0 -z-10 bg-black/78" />
            <div className="mx-auto max-w-6xl">
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <p className="text-xs uppercase tracking-[0.55em] text-cyan-200/80">
                            Confirmed Passes
                        </p>
                        <h1 className="mt-4 text-4xl font-black uppercase tracking-[0.14em] md:text-6xl">
                            My Tickets
                        </h1>
                    </div>
                    {/* Ticket status only reflects what was true at page-load —
                        a manual refresh lets a student confirm scan status
                        (e.g. right after walking through the gate) without a
                        full page reload. */}
                    <button
                        onClick={fetchTickets}
                        className="shrink-0 rounded-full border border-white/20 bg-white/8 px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-white/70 transition hover:border-cyan-200 hover:text-cyan-100"
                    >
                        Refresh
                    </button>
                </div>

                <div className="mt-10 grid gap-6 lg:grid-cols-2">
                    {tickets.map((ticket) => {
                        const isUsed = ticket.status === "used";
                        return (
                            <article key={ticket._id} className="rounded-lg border border-cyan-200/35 bg-black/58 p-6 shadow-[0_0_42px_rgba(34,211,238,0.16)] backdrop-blur-2xl">
                                {/* Ticket schema populates "event" (not "eventId"),
                                    and Event has "name" (not "title") */}
                                <h2 className="text-2xl font-black uppercase tracking-[0.12em]">
                                    {ticket.event?.name}
                                </h2>

                                {/* No "description" field on Event — club is the
                                    closest real field, shown if present. */}
                                {ticket.event?.club && (
                                    <p className="mt-4 text-sm leading-7 text-white/64">
                                        Hosted by {ticket.event.club}
                                    </p>
                                )}

                                <p className="mt-4 text-sm text-white/76">
                                    Venue: {ticket.event?.venue}
                                </p>

                                {/* Slotted tickets carry a slot number (1-5); 0 means
                                    the event had no slots. */}
                                {ticket.slot > 0 && (
                                    <p className="mt-2 text-xs font-bold uppercase tracking-[0.22em] text-cyan-100/70">
                                        Slot {ticket.slot}
                                    </p>
                                )}

                                <p className={`mt-2 text-xs font-bold uppercase tracking-[0.22em] ${isUsed ? "text-white/40" : "text-cyan-100"}`}>
                                    {isUsed ? "Checked In" : "Valid"}
                                </p>

                                {/* Ticket schema field is "qrToken", not "ticketId" */}
                                <p className="mt-2 text-xs font-bold uppercase tracking-[0.22em] text-cyan-100">
                                    Ticket ID: {ticket.qrToken}
                                </p>

                                {isUsed ? (
                                    // Already scanned — showing a live QR code for a
                                    // used, one-time ticket would be misleading, so
                                    // this replaces it with a scanned notice instead.
                                    <div className="mt-6 flex flex-col items-center gap-3 rounded-lg border border-white/15 bg-white/5 p-6 text-center">
                                        <CheckCircle2 size={40} className="text-white/60" />
                                        <p className="text-sm font-bold uppercase tracking-[0.16em] text-white/70">
                                            Ticket Already Scanned
                                        </p>
                                        {ticket.scannedAt && (
                                            <p className="text-xs text-white/45">
                                                Checked in on {formatDateTime(ticket.scannedAt)}
                                            </p>
                                        )}
                                    </div>
                                ) : (
                                    <div className="mt-6 flex justify-center rounded-lg bg-white p-5">
                                        <QRCodeCanvas value={ticket.qrToken} size={220} />
                                    </div>
                                )}
                            </article>
                        )
                    })}

                    {!tickets.length && (
                        <div className="rounded-lg border border-white/12 bg-black/48 p-8 text-white/68 backdrop-blur-xl">
                            No tickets booked yet.
                        </div>
                    )}
                </div>
            </div>
        </main>
    )
}   