import { useEffect, useState } from "react";
import {
  ArrowDownUp,
  Camera,
  Check,
  ChevronDown,
  CircleHelp,
  DoorOpen,
  Eye,
  EyeOff,
  Focus,
  Home,
  Layers3,
  Maximize2,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
  Ruler,
  Shield,
  Wind,
} from "lucide-react";
import { semiDetachedHouse } from "../building/definition";
import { HouseCanvas, type ObservationMode } from "../scene/HouseCanvas";

const modes: { id: ObservationMode; label: string; detail: string; icon: typeof Eye }[] = [
  { id: "orbit", label: "Exterior orbit", detail: "Orbit, pan and zoom around the property", icon: Eye },
  { id: "walk", label: "First person", detail: "Click the scene, then use WASD and mouse", icon: MousePointer2 },
  { id: "cutaway", label: "Cutaway", detail: "Inspect both furnished floors", icon: Layers3 },
  { id: "plan", label: "Tactical plan", detail: "Overhead ground-floor room layout", icon: Ruler },
];

function formatTime(seconds: number) {
  const mins = Math.floor(seconds / 60).toString().padStart(2, "0");
  const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${mins}:${secs}`;
}

export default function App() {
  const [mode, setMode] = useState<ObservationMode>("orbit");
  const [elapsed, setElapsed] = useState(0);
  const [sessionRunning, setSessionRunning] = useState(false);
  const [activeRoom, setActiveRoom] = useState("Exterior");
  const [recentAction, setRecentAction] = useState("Select a door or window in the 3D view to operate it.");
  const [history, setHistory] = useState<string[]>([]);
  const [detailsOpen, setDetailsOpen] = useState(true);

  useEffect(() => {
    if (!sessionRunning) return undefined;
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [sessionRunning]);

  const changeOpening = (label: string, open: boolean) => {
    const action = `${label} ${open ? "opened" : "closed"}`;
    setRecentAction(action);
    setHistory((events) => [action, ...events].slice(0, 5));
  };

  const resetSession = () => {
    setSessionRunning(false);
    setElapsed(0);
    setMode("orbit");
    setActiveRoom("Exterior");
    setHistory([]);
    setRecentAction("Session reset. The building is unchanged.");
  };

  const activeMode = modes.find((item) => item.id === mode) ?? modes[0];
  const ActiveModeIcon = activeMode.icon;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><Shield size={20} strokeWidth={2.2} /></div>
          <div>
            <div className="brand-name">TACVENT<span> / </span>CFBT</div>
            <div className="brand-caption">FIRE BEHAVIOUR TRAINING ENVIRONMENT</div>
          </div>
        </div>
        <div className="topbar-center">
          <span className="live-dot" />
          <span>ENVIRONMENT PREVIEW</span>
          <span className="topbar-divider">/</span>
          <span className="topbar-property">SEMI-DETACHED · UK RESIDENTIAL</span>
        </div>
        <div className="topbar-actions">
          <span className="build-tag">BUILD 001–003</span>
          <button className="icon-button" title="Help and controls" aria-label="Help and controls" onClick={() => setDetailsOpen((open) => !open)}>
            <CircleHelp size={17} />
          </button>
        </div>
      </header>

      <div className="workspace">
        <aside className="left-rail">
          <section className="section-block property-block">
            <div className="eyebrow">TRAINING PROPERTY</div>
            <div className="property-title">Three-bedroom<br />semi-detached</div>
            <div className="property-subtitle"><span className="status-dot" /> Familiarisation environment</div>
            <div className="property-quickstats">
              <div><strong>2</strong><span>FLOORS</span></div>
              <div><strong>10</strong><span>ROOMS</span></div>
              <div><strong>{semiDetachedHouse.openings.length}</strong><span>OPENINGS</span></div>
            </div>
          </section>

          <section className="section-block">
            <div className="section-heading"><span>OBSERVATION MODE</span><span className="section-count">04</span></div>
            <div className="mode-list">
              {modes.map(({ id, label, detail, icon: Icon }) => (
                <button key={id} className={`mode-option ${mode === id ? "selected" : ""}`} onClick={() => setMode(id)}>
                  <span className="mode-icon"><Icon size={16} /></span>
                  <span className="mode-copy"><strong>{label}</strong><small>{detail}</small></span>
                  {mode === id && <span className="mode-active"><Check size={12} /></span>}
                </button>
              ))}
            </div>
          </section>

          <section className="section-block walk-controls">
            <div className="section-heading"><span>WALKTHROUGH SESSION</span><span className={`session-status ${sessionRunning ? "active" : ""}`}><span />{sessionRunning ? "RUNNING" : "READY"}</span></div>
            <div className="session-clock">{formatTime(elapsed)}<span>ELAPSED</span></div>
            <div className="session-buttons">
              <button className={`primary-button ${sessionRunning ? "pause-button" : ""}`} onClick={() => setSessionRunning((running) => !running)}>
                {sessionRunning ? <Pause size={15} /> : <Play size={15} />}
                {sessionRunning ? "Pause session" : "Start session"}
              </button>
              <button className="square-button" title="Reset session" aria-label="Reset session" onClick={resetSession}><RotateCcw size={15} /></button>
            </div>
            <p className="micro-note">Session timer only. Fire and airflow physics are not yet active.</p>
          </section>

          <div className="left-rail-bottom">
            <div className="access-note"><Shield size={15} /><span>TRAINING USE ONLY<br /><b>Not for live incident prediction</b></span></div>
            <div className="version-line">CFBT DEVELOPMENT SERIES <span>·</span> 0.1.0</div>
          </div>
        </aside>

        <section className="viewport-column" aria-label="Three-dimensional property viewport">
          <div className="viewport-toolbar">
            <div className="viewport-context"><Home size={15} /><span>{mode === "walk" ? activeRoom : mode === "plan" ? "Ground floor plan" : "Property overview"}</span><ChevronDown size={13} /></div>
            <div className="viewport-tools">
              <span className="view-indicator"><ActiveModeIcon size={14} />{activeMode.label.toUpperCase()}</span>
              <span className="tool-separator" />
              <button className="toolbar-button" title="Reset view" aria-label="Reset view" onClick={() => setMode("orbit")}><Focus size={15} /></button>
              <button className="toolbar-button" title="Full screen" aria-label="Full screen" onClick={() => document.querySelector(".viewport-column")?.requestFullscreen?.()}><Maximize2 size={15} /></button>
            </div>
          </div>
          <div className="canvas-frame">
            <HouseCanvas mode={mode} onInteraction={changeOpening} onRoomChange={setActiveRoom} />
            {mode === "walk" && (
              <>
                <div className="walk-reticle"><span /></div>
                <div className="walk-hint"><MousePointer2 size={14} /> CLICK VIEW TO LOOK · WASD TO MOVE · ESC TO RELEASE</div>
              </>
            )}
            {mode === "plan" && <div className="plan-tag">GROUND FLOOR <span>·</span> SCHEMATIC OVERLAY</div>}
            <div className="scene-caption"><span className="caption-dot" />{recentAction}</div>
            <div className="compass"><ArrowDownUp size={13} /><span>N</span><i /></div>
            <div className="scale-indicator"><span /><small>5 m</small></div>
          </div>
          <div className="viewport-footer">
            <div><span className="footer-key">PROPERTY</span><span>UK SEMI-DETACHED</span></div>
            <div><span className="footer-key">CURRENT VIEW</span><span>{activeMode.label.toUpperCase()}</span></div>
            <div><span className="footer-key">LOCATION</span><span>{activeRoom.toUpperCase()}</span></div>
            <div className="render-status"><span /> WEBGL · REAL-TIME</div>
          </div>
        </section>

        <aside className={`right-rail ${detailsOpen ? "" : "collapsed"}`}>
          <div className="right-panel-heading"><div><div className="eyebrow">SITUATIONAL AWARENESS</div><h2>Environment</h2></div><button className="icon-button small" aria-label="Collapse environment panel" onClick={() => setDetailsOpen((open) => !open)}>{detailsOpen ? <EyeOff size={15} /> : <Eye size={15} />}</button></div>
          {detailsOpen && <>
            <div className="not-active-card">
              <div className="not-active-icon"><Wind size={17} /></div>
              <div><strong>Physics engine not active</strong><span>No fire, smoke, temperature or airflow values are being generated in this build.</span></div>
            </div>
            <section className="data-section">
              <div className="data-heading">PROPERTY PROFILE <span>GEOMETRY</span></div>
              <div className="data-row"><span>Building footprint</span><b>12 × 9 m</b></div>
              <div className="data-row"><span>Storey height</span><b>2.85 m</b></div>
              <div className="data-row"><span>Compartments</span><b>10 defined</b></div>
              <div className="data-row"><span>Interactive openings</span><b>{semiDetachedHouse.openings.length} defined</b></div>
              <div className="data-row"><span>Current room</span><b>{activeRoom}</b></div>
            </section>
            <section className="data-section">
              <div className="data-heading">INTERACTION LOG <span>{history.length.toString().padStart(2, "0")}</span></div>
              {history.length ? <div className="event-list">{history.map((event, index) => <div className="event-row" key={`${event}-${index}`}><span className="event-mark"><DoorOpen size={13} /></span><span>{event}</span><time>{formatTime(elapsed)}</time></div>)}</div> : <div className="empty-log">Door and window actions will appear here.</div>}
            </section>
            <section className="data-section build-progress">
              <div className="data-heading">DEVELOPMENT PACKAGE <span>03 / 12</span></div>
              <div className="progress-track"><span /></div>
              <div className="progress-label"><span>Technical foundation</span><b>Environment &amp; interaction</b></div>
              <div className="package-note"><span className="package-check"><Check size={10} /></span>Browser renderer and house interaction online</div>
              <div className="package-note pending"><span className="package-pending" />Fire dynamics and tactical ventilation not yet implemented</div>
            </section>
            <div className="reference-note"><Camera size={14} /><span>Procedural geometry · no third-party model assets used</span></div>
          </>}
        </aside>
      </div>
      <footer className="global-footer">
        <span><span className="footer-dot" />LOCAL PREVIEW</span>
        <span className="footer-disclaimer">Educational environment · simulated conditions are not operational predictions</span>
        <span>UK FIRE &amp; RESCUE TRAINING</span>
      </footer>
    </main>
  );
}
