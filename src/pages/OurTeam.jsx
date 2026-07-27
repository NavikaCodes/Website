import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import HexGrid from "../components/HexGrid";
import SplashCursor from "../components/SplashCursor";
import api from "../services/api";
import "./ourTeam.css";

// Backend group -> display label, matches the categories stored in Mongo
// (see backend/src/models/TeamMember.js: faculty | osc | core | mentor).
const TEAM_GROUP_META = [
  { key: "osc", label: "OSC" },
  { key: "core", label: "Core Team" },
  { key: "mentor", label: "Mentors" },
];

// GET /api/team returns { faculty: [], osc: [], core: [], mentor: [] } where
// each entry is { id, name, branch, designation, imageUrl, order }.
// HexGrid/MemberCard expect { name, role, photo }, so map fields per category:
// faculty uses `designation` as the role, everyone else uses `branch`.
function toMember(entry, isFaculty) {
  return {
    name: entry.name,
    role: isFaculty ? entry.designation : entry.branch,
    photo: entry.imageUrl,
  };
}

export default function OurTeam() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get("tab") === "team" ? "team" : "faculty";
  const [tab, setTab] = useState(initialTab);

  const [faculty, setFaculty] = useState([]);
  const [teamGroups, setTeamGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchTeam() {
      try {
        setLoading(true);
        setError(null);
        const res = await api.get("/api/team");
        if (cancelled) return;

        const data = res.data || {};
        setFaculty((data.faculty || []).map((m) => toMember(m, true)));
        setTeamGroups(
          TEAM_GROUP_META.map(({ key, label }) => ({
            key,
            label,
            members: (data[key] || []).map((m) => toMember(m, false)),
          }))
        );
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to load team:", err);
          setError("Couldn't load the team right now. Please try again later.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchTeam();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="team-screen">
      <SplashCursor
        RAINBOW_MODE={false}
        COLOR="#d946ef"
        DENSITY_DISSIPATION={3.2}
        VELOCITY_DISSIPATION={2.4}
        SPLAT_RADIUS={0.22}
        CURL={3}
        SPLAT_FORCE={7500}
      />
      <div className="video-layer">
        <video
          autoPlay muted loop playsInline
          src="/media/stellar-scroll-60fps.mp4"
          style={{ transform: "translateZ(0) scale(1.015)" }}
        />
      </div>
      <div className="cosmic-wash team-wash" />
      <div className="starfield" aria-hidden="true">
        {Array.from({ length: 50 }, (_, i) => ({
          id: i,
          left: `${(i * 41.3) % 100}%`,
          top: `${(i * 67.7) % 100}%`,
          size: 1 + (i % 3),
          delay: `${(i % 9) * -0.55}s`,
        })).map((s) => (
          <i key={s.id} style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay }} />
        ))}
      </div>

      <div className="team-content">
        <div className="mx-auto w-full max-w-7xl">
          <button
            onClick={() => navigate(-1)}
            className="mb-10 inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/30 px-5 py-2.5 text-xs font-bold uppercase tracking-[0.2em] text-white/80 backdrop-blur-xl transition hover:border-cyan-300 hover:text-cyan-200"
          >
            <ArrowLeft size={16} />
            Back
          </button>

          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-[0.4em] text-cyan-300">
              The People Behind Frosh
            </p>
            <h1 className="mt-4 text-4xl font-black uppercase tracking-[0.08em] md:text-6xl">
              Team &amp; Faculty
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-white/60 md:text-base">
              Hover a piece to meet the person behind it — every card here helped put Frosh together.
            </p>
          </div>

          <div className="mb-16 mt-10 flex justify-center gap-4">
            <button
              onClick={() => setTab("faculty")}
              className={`rounded-full px-8 py-3 text-sm font-bold uppercase tracking-[0.12em] transition ${
                tab === "faculty"
                  ? "bg-cyan-400 text-[#05030d] shadow-[0_0_30px_rgba(34,211,238,0.45)]"
                  : "border border-white/15 bg-white/5 text-white/70 hover:bg-white/10"
              }`}
            >
              Faculty
            </button>
            <button
              onClick={() => setTab("team")}
              className={`rounded-full px-8 py-3 text-sm font-bold uppercase tracking-[0.12em] transition ${
                tab === "team"
                  ? "bg-cyan-400 text-[#05030d] shadow-[0_0_30px_rgba(34,211,238,0.45)]"
                  : "border border-white/15 bg-white/5 text-white/70 hover:bg-white/10"
              }`}
            >
              Team
            </button>
          </div>

          {loading && (
            <p className="text-center text-sm uppercase tracking-[0.2em] text-white/60">
              Loading team…
            </p>
          )}

          {!loading && error && (
            <p className="text-center text-sm uppercase tracking-[0.2em] text-red-300">
              {error}
            </p>
          )}

          {!loading && !error && tab === "faculty" && (
            <div>
              <h3 className="mb-10 text-center text-2xl font-black uppercase tracking-[0.1em] md:text-3xl">
                Faculty
              </h3>
              {faculty.length > 0 ? (
                <HexGrid members={faculty} maxWidth={640} />
              ) : (
                <p className="text-center text-sm text-white/50">No faculty added yet.</p>
              )}
            </div>
          )}

          {!loading && !error && tab === "team" && (
            <div className="flex flex-col gap-24">
              {teamGroups.map((group) => {
                const maxWidth =
                  group.key === "mentor" ? 1400 : group.key === "core" ? 820 : 480;
                return (
                  <div key={group.key}>
                    <h3 className="mb-10 text-center text-2xl font-black uppercase tracking-[0.1em] md:text-3xl">
                      {group.label}{" "}
                      <span className="text-cyan-300">({group.members.length})</span>
                    </h3>
                    {group.members.length > 0 ? (
                      <HexGrid members={group.members} maxWidth={maxWidth} />
                    ) : (
                      <p className="text-center text-sm text-white/50">
                        No {group.label.toLowerCase()} added yet.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}