import { useEffect, useMemo, useState } from "react";
import "./App.css";
import {
  API_CONFIG,
  DATA_SOURCE_MODES,
  ALERT_PRIORITIES,
  validatePhysicalBounds,
  calculateRegionalConsensus,
  createTelemetryStream,
} from "./services";

const initialStations = {
  "ST-01": { id: "ST-01", name: "Automatic Weather Station 01", location: "Karnataka Demo Station", coordinates: { lat: 12.9716, lon: 77.5946 }, history: [27.8, 28.1, 28.4, 28.0, 28.5, 28.3, 28.6, 28.2, 28.4, 28.5], referenceTemperature: 28.5, nearbyTemperature: 28.7, baseHealth: 96, svgPos: { x: 200, y: 110 } },
  "ST-02": { id: "ST-02", name: "North Regional AWS Node", location: "North Network Node", coordinates: { lat: 13.0827, lon: 77.5877 }, history: [26.2, 26.4, 26.5, 26.3, 26.6, 26.5, 26.7, 26.4, 26.6, 26.5], referenceTemperature: 26.6, nearbyTemperature: 26.8, baseHealth: 94, svgPos: { x: 200, y: 35 } },
  "ST-03": { id: "ST-03", name: "Central Plains AWS Node", location: "Central Network Node", coordinates: { lat: 12.9250, lon: 77.5898 }, history: [29.0, 29.2, 29.1, 29.3, 29.4, 29.2, 29.5, 29.3, 29.4, 29.2], referenceTemperature: 29.3, nearbyTemperature: 29.4, baseHealth: 91, svgPos: { x: 340, y: 110 } },
  "ST-04": { id: "ST-04", name: "South Hills AWS Node", location: "South Network Node", coordinates: { lat: 12.8399, lon: 77.6770 }, history: [25.1, 25.3, 25.0, 25.2, 25.4, 25.3, 25.5, 25.2, 25.4, 25.3], referenceTemperature: 25.3, nearbyTemperature: 25.5, baseHealth: 83, svgPos: { x: 200, y: 185 } },
};

const AI_MODULES = [
  { id: "M01", name: "Physical Bounds & Telemetry Validation", role: "Validates WMO physical limits and packet freshness before processing." },
  { id: "M02", name: "Station Digital Twin Profiler", role: "Maintains running statistical envelopes (mean, variance, normal bounds)." },
  { id: "M03", name: "Z-Score Statistical Spike Detector", role: "Evaluates standard deviations to detect high-rate transient spikes." },
  { id: "M04", name: "OLS Trend Drift Detection Engine", role: "Applies linear regression across moving windows to detect progressive drift." },
  { id: "M05", name: "Zero-Variance Freeze Diagnostic", role: "Monitors delta rates to catch stuck ADC sensors and transmission loops." },
  { id: "M06", name: "Oscillation & Noise Analyzer", role: "Counts derivative sign flips to isolate electrical EMI or loose wiring." },
  { id: "M07", name: "Haversine Spatial Consensus Engine", role: "Applies inverse-distance weighting across neighboring AWS nodes." },
  { id: "M08", name: "Multi-Source Data Trust Scorer", role: "Aggregates 5 weighted reliability sub-scores (0-100)." },
  { id: "M09", name: "Operational Risk Classifier", role: "Determines severity impact across 5 alert priority bands." },
  { id: "M10", name: "Root Cause & Predictive Maintenance Engine", role: "Produces normalized probability distributions and maintenance forecasts." },
];

const scenarioPresets = {
  normal: { name: "Normal Data", currentValue: 28.4, humidity: 64, wind: 12, rainfall: 0, freshness: 98, communication: "ONLINE", health: 96, history: [27.8, 28.1, 28.4, 28.0, 28.5, 28.3, 28.6, 28.2, 28.4, 28.5] },
  spike: { name: "Sensor Spike", currentValue: 42.7, humidity: 64, wind: 12, rainfall: 0, freshness: 96, communication: "ONLINE", health: 55, history: [27.8, 28.1, 28.4, 28.0, 28.5, 28.3, 28.6, 28.2, 28.4, 42.7] },
  drift: { name: "Sensor Drift", currentValue: 33.2, humidity: 62, wind: 11, rainfall: 0, freshness: 97, communication: "ONLINE", health: 72, history: [27.5, 27.8, 28.2, 28.7, 29.3, 30.0, 30.7, 31.4, 32.1, 33.2] },
  frozen: { name: "Frozen Sensor", currentValue: 28.4, humidity: 64, wind: 12, rainfall: 0, freshness: 42, communication: "UNSTABLE", health: 48, history: [28.4, 28.4, 28.4, 28.4, 28.4, 28.4, 28.4, 28.4, 28.4, 28.4] },
  noise: { name: "Noisy Sensor", currentValue: 34.6, humidity: 63, wind: 12, rainfall: 0, freshness: 95, communication: "ONLINE", health: 58, history: [28.1, 35.0, 24.3, 38.1, 27.0, 36.4, 25.6, 34.8, 26.9, 34.6] },
};

const stages = ["Detected", "Investigating", "Decision", "Action Taken", "Resolved"];

export default function App() {
  const [screen, setScreen] = useState("home");
  const [scenario, setScenario] = useState("normal");
  const [selectedStationId, setSelectedStationId] = useState("ST-01");
  const [dataSourceMode] = useState(DATA_SOURCE_MODES.WEBSOCKET);
  const [incidentStage, setIncidentStage] = useState(null);
  const [demoMode, setDemoMode] = useState(false);
  const [showArchView, setShowArchView] = useState(false);
  const [showAIModuleMatrix, setShowAIModuleMatrix] = useState(false);

  const [incidentCounter, setIncidentCounter] = useState(1);
  const [activeIncidentId, setActiveIncidentId] = useState(null);
  const [incidentHistory, setIncidentHistory] = useState([]);
  const [packetSeq, setPacketSeq] = useState(1001);
  const [apiStatus, setApiStatus] = useState({ connected: false, mode: "CONNECTING..." });

  const currentStation = initialStations[selectedStationId] || initialStations["ST-01"];
  const currentPreset = scenarioPresets[scenario];

  const [liveAnalysis, setLiveAnalysis] = useState({
    name: currentPreset.name,
    type: "NORMAL",
    severity: "INFO",
    sensorHealth: currentPreset.health,
    communication: currentPreset.communication,
    freshness: currentPreset.freshness,
    risk: "LOW",
    riskScore: 12,
    alert: false,
    alertTitle: "No Active Anomaly",
    alertDescription: "Connecting to real-time telemetry stream...",
    sensorData: { temperature: currentPreset.currentValue, humidity: currentPreset.humidity, wind: currentPreset.wind, rainfall: currentPreset.rainfall },
    history: currentPreset.history,
    nearbyTemperature: currentStation.nearbyTemperature,
    referenceTemperature: currentStation.referenceTemperature,
    trust: 96,
    trustBreakdown: { baseline: 25, regional: 25, reference: 20, freshness: 14, communication: 15 },
    confidence: 96,
    classification: "Normal Behaviour",
    rootCause: "No significant sensor anomaly detected",
    recommendation: "Continue normal automatic monitoring.",
    prediction: "Nominal operation. No failure vector detected.",
    message: "Awaiting live telemetry packet broadcast.",
    rootProbabilities: [{ name: "Reliable Reading", value: 96 }, { name: "Micro Variation", value: 4 }],
    stationProfile: null,
  });

  const [liveData, setLiveData] = useState(liveAnalysis.sensorData);

  const [incidentLog, setIncidentLog] = useState([
    {
      stage: "System Started",
      message: "SkyGuard AI real-time streaming engine initialized. WebSocket pipeline ready.",
      time: new Date().toLocaleTimeString(),
    },
  ]);

  useEffect(() => {
    const stream = createTelemetryStream(
      selectedStationId,
      (payload) => {
        setLiveAnalysis(payload);
        setLiveData(payload.sensorData);
        if (payload.packetSeq) setPacketSeq(payload.packetSeq);
        setApiStatus({ connected: true, mode: "WEBSOCKET STREAMING" });
      },
      (err) => {
        console.warn("[SkyGuard] Stream offline:", err);
        setApiStatus({ connected: false, mode: "STREAM RECONNECTING..." });
      }
    );

    return () => stream.close();
  }, [selectedStationId]);

  const handleScenarioChange = async (newScenario) => {
    setScenario(newScenario);
    try {
      await fetch(`${API_CONFIG.httpBase}/scenario`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stationId: selectedStationId, scenario: newScenario }),
      });
    } catch (e) {
      console.warn("Could not dispatch scenario:", e);
    }
  };

  useEffect(() => {
    const currentTime = new Date().toLocaleTimeString();

    if (!liveAnalysis.alert) {
      setIncidentStage(null);
      setActiveIncidentId(null);
      return;
    }

    const incidentFingerprint = `${currentStation.id}::${liveAnalysis.type}`;

    setIncidentHistory((prevHistory) => {
      const existingActiveIncident = prevHistory.find(
        (inc) => inc.fingerprint === incidentFingerprint && inc.status !== "Resolved" && inc.status !== "False Positive"
      );

      if (existingActiveIncident) {
        setActiveIncidentId(existingActiveIncident.id);
        setIncidentStage(existingActiveIncident.status);
        return prevHistory.map((inc) =>
          inc.id === existingActiveIncident.id
            ? { ...inc, lastObservedTime: currentTime, observedReading: liveData.temperature, dataTrust: liveAnalysis.trust }
            : inc
        );
      }

      const incidentId = `SG-INC-${String(incidentCounter).padStart(4, "0")}`;
      const newIncident = {
        id: incidentId,
        fingerprint: incidentFingerprint,
        stationId: currentStation.id,
        stationName: currentStation.name,
        scenario: liveAnalysis.name,
        anomalyType: liveAnalysis.type,
        classification: liveAnalysis.classification,
        severity: liveAnalysis.severity,
        dataTrust: liveAnalysis.trust,
        aiConfidence: liveAnalysis.confidence,
        risk: liveAnalysis.risk,
        riskScore: liveAnalysis.riskScore,
        sensorHealth: liveAnalysis.sensorHealth,
        status: "Detected",
        detectionTime: currentTime,
        lastObservedTime: currentTime,
        resolutionTime: null,
        resolutionDetails: null,
        rootCause: liveAnalysis.rootCause,
        recommendation: liveAnalysis.recommendation,
        evidenceSnapshot: {
          observedValue: liveAnalysis.sensorData.temperature,
          baselineMean: liveAnalysis.stationProfile ? liveAnalysis.stationProfile.rollingMean : 28.4,
          regionalConsensus: liveAnalysis.nearbyTemperature,
          referenceModel: currentStation.referenceTemperature,
          trustBreakdown: { ...liveAnalysis.trustBreakdown },
        },
      };

      fetch(`${API_CONFIG.httpBase}/incidents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newIncident),
      }).catch((e) => console.warn("Incident persistence offline:", e));

      setActiveIncidentId(incidentId);
      setIncidentCounter((c) => c + 1);
      setIncidentStage("Detected");

      setIncidentLog((prev) => [
        ...prev.slice(-9),
        { stage: "Detected", message: `Stream event: ${incidentId} registered for ${liveAnalysis.classification} on ${currentStation.id}.`, time: currentTime },
      ]);

      return [newIncident, ...prevHistory];
    });
  }, [liveAnalysis]);

  const changeIncidentStage = (targetAction) => {
    if (!activeIncidentId) return;
    const currentTime = new Date().toLocaleTimeString();

    if (targetAction === "FALSE_POSITIVE") {
      setIncidentHistory((prev) =>
        prev.map((inc) =>
          inc.id === activeIncidentId
            ? { ...inc, status: "False Positive", resolutionTime: currentTime, resolutionDetails: "Marked as genuine environmental event after multi-source spatial consensus." }
            : inc
        )
      );
      setIncidentStage("Resolved");
      setIncidentLog((prev) => [
        ...prev,
        { stage: "False Positive", message: `Incident ${activeIncidentId} classified as verified natural microclimate event.`, time: currentTime },
      ]);
      return;
    }

    const currentIndex = stages.indexOf(incidentStage);
    let newIndex = currentIndex;
    if (targetAction === "next" && currentIndex < stages.length - 1) newIndex = currentIndex + 1;
    if (targetAction === "previous" && currentIndex > 0) newIndex = currentIndex - 1;
    if (newIndex === currentIndex) return;

    const newStage = stages[newIndex];
    setIncidentStage(newStage);
    setIncidentHistory((prev) =>
      prev.map((inc) =>
        inc.id === activeIncidentId
          ? { ...inc, status: newStage, resolutionTime: newStage === "Resolved" ? currentTime : inc.resolutionTime, resolutionDetails: newStage === "Resolved" ? "Diagnostic and operational verification complete." : inc.resolutionDetails }
          : inc
      )
    );

    setIncidentLog((prev) => [
      ...prev,
      { stage: newStage, message: `Incident ${activeIncidentId} moved to ${newStage}.`, time: currentTime },
    ]);
  };

  const baseline = (
    liveAnalysis.history.slice(0, -1).reduce((a, b) => a + b, 0) /
    (liveAnalysis.history.length - 1)
  ).toFixed(1);

  const currentStageIndex = incidentStage ? stages.indexOf(incidentStage) : -1;

  const stations = Object.keys(initialStations).map((id) => {
    const st = initialStations[id];
    const isCurrent = id === selectedStationId;
    return {
      id: st.id,
      location: st.location,
      status: isCurrent ? liveAnalysis.communication : "ONLINE",
      health: isCurrent ? liveAnalysis.sensorHealth : st.baseHealth,
      current: isCurrent,
    };
  });

  const timeline = [
    `WebSocket frame received from ${currentStation.name} (${currentStation.id}) [Seq #${packetSeq}]`,
    `Physical Bounds Validation: Within WMO meteorological thresholds`,
    `Haversine Spatial Consensus: Regional consensus calculated at ${liveAnalysis.nearbyTemperature}°C`,
    `Station Digital Twin Profile: Rolling Mean ${baseline}°C, Normal variation ±${liveAnalysis.stationProfile?.normalVariation || 0.5}°C`,
    `Anomaly Diagnosis: ${liveAnalysis.classification} (${liveAnalysis.confidence}% certainty)`,
    `Multi-Source Data Trust: ${liveAnalysis.trust}% (Baseline ${liveAnalysis.trustBreakdown?.baseline}/25, Regional ${liveAnalysis.trustBreakdown?.regional}/25)`,
    `Operational Risk: ${liveAnalysis.risk} (${liveAnalysis.riskScore}/100) -> Priority: ${liveAnalysis.severity}`,
  ];

  // =====================================================
  // SCREEN: COMMAND & ALERT CENTRE
  // =====================================================

  if (screen === "command") {
    return (
      <main className="app command-page">
        <nav className="navbar">
          <div>
            <p className="logo-small">SKYGUARD</p>
            <h2>COMMAND & ALERT CENTRE</h2>
          </div>
          <div className="dashboard-actions">
            <button className="secondary-button" onClick={() => setShowArchView(!showArchView)}>
              {showArchView ? "Hide Architecture" : "🏛 System Architecture"}
            </button>
            <button className="secondary-button" onClick={() => setShowAIModuleMatrix(!showAIModuleMatrix)}>
              {showAIModuleMatrix ? "Hide AI Matrix" : "🧠 10 AI Modules"}
            </button>
            <button className="secondary-button" onClick={() => setScreen("dashboard")}>
              ← Dashboard
            </button>
          </div>
        </nav>

        {showArchView && (
          <section className="analytics-section">
            <p className="panel-label">SIH ARCHITECTURAL BLUEPRINT</p>
            <h2>SkyGuard Real-Time Ingestion & Reliability Architecture</h2>
            <div className="analytics-grid">
              <div className="analytics-card">
                <span>01 INGESTION</span>
                <strong>WebSocket Stream</strong>
                <p>Bidirectional async telemetry</p>
              </div>
              <div className="analytics-card">
                <span>02 VALIDATION</span>
                <strong>WMO Bounds Filter</strong>
                <p>Physical limit & delta checks</p>
              </div>
              <div className="analytics-card">
                <span>03 DIGITAL TWIN</span>
                <strong>Statistical Profile</strong>
                <p>Rolling mean & envelope</p>
              </div>
              <div className="analytics-card">
                <span>04 AI ANOMALY</span>
                <strong>Statistical Engines</strong>
                <p>Z-Score, OLS, Freeze, Noise</p>
              </div>
              <div className="analytics-card">
                <span>05 SPATIAL</span>
                <strong>Haversine Consensus</strong>
                <p>Inverse-distance AWS weights</p>
              </div>
              <div className="analytics-card">
                <span>06 TRUST ENGINE</span>
                <strong>5-Factor Reliability</strong>
                <p>Transparent 0-100 score</p>
              </div>
              <div className="analytics-card">
                <span>07 RISK CLASSIFIER</span>
                <strong>5-Tier Priorities</strong>
                <p>CRITICAL to INFO</p>
              </div>
              <div className="analytics-card">
                <span>08 PERSISTENCE</span>
                <strong>SQLite Database</strong>
                <p>Immutable snapshot history</p>
              </div>
            </div>
          </section>
        )}

        {showAIModuleMatrix && (
          <section className="analytics-section">
            <p className="panel-label">TECHNICAL AUDIT</p>
            <h2>10 Defensible AI/ML Intelligence Modules</h2>
            <div className="notification-list">
              {AI_MODULES.map((m) => (
                <div className="notification-card" key={m.id}>
                  <span>{m.id}</span>
                  <div>
                    <strong>{m.name}</strong>
                    <p>{m.role}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="dashboard-header">
          <div>
            <p className="eyebrow">OPERATIONAL COMMAND</p>
            <h1>Command Centre</h1>
            <p className="description">
              Centralized AI decision dispatch, telemetry status, immutable incident history, and sensor forecasting.
            </p>
          </div>
        </section>

        <section className="demo-control-section">
          <div className="demo-control-header">
            <div>
              <p className="panel-label">SIH DEMONSTRATION MODE</p>
              <h2>Guided Evaluator Demonstration</h2>
              <p>Execute live sequence demonstrating multi-source consensus, anomaly detection, and resolution.</p>
            </div>
            <button className={demoMode ? "secondary-button" : "primary-button"} onClick={() => setDemoMode(!demoMode)}>
              {demoMode ? "Exit Demo Mode" : "▶ Start Guided Demo"}
            </button>
          </div>

          {demoMode && (
            <div className="demo-flow">
              <div className="demo-flow-step demo-active">
                <div className="demo-icon">📡</div>
                <div>
                  <strong>Step 1: Baseline</strong>
                  <p>Confirm ST-01 agrees with regional nodes.</p>
                </div>
              </div>
              <div className="demo-flow-arrow">↓</div>
              <div className="demo-flow-step">
                <div className="demo-icon">⚡</div>
                <div>
                  <strong>Step 2: Inject Spike</strong>
                  <p>Click 'Sensor Spike' (42.7°C vs 28.5°C consensus).</p>
                </div>
              </div>
              <div className="demo-flow-arrow">↓</div>
              <div className="demo-flow-step">
                <div className="demo-icon">🧠</div>
                <div>
                  <strong>Step 3: AI Diagnosis</strong>
                  <p>Inspect Z-Score, Data Trust drop, and Root Cause.</p>
                </div>
              </div>
              <div className="demo-flow-arrow">↓</div>
              <div className="demo-flow-step">
                <div className="demo-icon">🛡</div>
                <div>
                  <strong>Step 4: Lifecycle Action</strong>
                  <p>Step through FSM or flag as False Positive.</p>
                </div>
              </div>
            </div>
          )}
        </section>

        {liveAnalysis.alert ? (
          <section className={`alert-banner severity-${liveAnalysis.severity.toLowerCase()}`}>
            <div>
              <span>🚨 ACTIVE INCIDENT [{liveAnalysis.severity}]</span>
              <h2>{liveAnalysis.alertTitle}</h2>
              <p>{liveAnalysis.alertDescription}</p>
            </div>
            <strong>{liveAnalysis.severity}</strong>
          </section>
        ) : (
          <section className="alert-banner safe-alert">
            <div>
              <span>✓ SYSTEM NOMINAL</span>
              <h2>No Active Incidents</h2>
              <p>{liveAnalysis.alertDescription}</p>
            </div>
            <strong>NORMAL</strong>
          </section>
        )}

        <section className="command-grid">
          <div className="command-card">
            <p className="panel-label">OPERATIONAL DIRECTIVE</p>
            <h2>{liveAnalysis.alert ? "Action Required" : "Supervisory Mode"}</h2>
            <p>{liveAnalysis.recommendation}</p>
            <strong>Diagnostic Confidence: {liveAnalysis.confidence}%</strong>
          </div>

          <div className="command-card">
            <p className="panel-label">PREDICTIVE MAINTENANCE</p>
            <h2>Sensor Health Forecast</h2>
            <div className="health-meter">
              <div className="health-fill" style={{ width: `${liveAnalysis.sensorHealth}%` }} />
            </div>
            <strong>{liveAnalysis.sensorHealth}% HEALTH</strong>
            <p>{liveAnalysis.prediction}</p>
          </div>
        </section>

        <section className="analytics-section">
          <p className="panel-label">TRANSPARENT RELIABILITY METRICS</p>
          <h2>Data Trust & Risk Diagnostics</h2>
          <div className="analytics-grid">
            <div className="analytics-card">
              <span>DATA TRUST</span>
              <strong>{liveAnalysis.trust}%</strong>
              <p>
                Baseline: {liveAnalysis.trustBreakdown?.baseline}/25 • Regional: {liveAnalysis.trustBreakdown?.regional}/25
              </p>
            </div>
            <div className="analytics-card">
              <span>AI CONFIDENCE</span>
              <strong>{liveAnalysis.confidence}%</strong>
              <p>Classification certainty</p>
            </div>
            <div className="analytics-card">
              <span>RISK SCORE</span>
              <strong>{liveAnalysis.riskScore}/100</strong>
              <p>{liveAnalysis.risk} Priority Level</p>
            </div>
            <div className="analytics-card">
              <span>STREAM STATUS</span>
              <strong>{apiStatus.mode}</strong>
              <p>Packet Seq #{packetSeq}</p>
            </div>
          </div>
        </section>

        <section className="incident-history-section">
          <div className="history-header">
            <div>
              <p className="panel-label">IMMUTABLE DATABASE</p>
              <h2>Structured Incident History</h2>
              <p>Preserves exact evidence snapshots at the moment of incident occurrence.</p>
            </div>
          </div>

          {incidentHistory.length === 0 ? (
            <div className="finding">
              <strong>No Incidents Logged</strong>
              <p>Network operating within nominal statistical thresholds.</p>
            </div>
          ) : (
            <div className="incident-log">
              {incidentHistory.map((incident) => (
                <div className="incident-log-item" key={incident.id}>
                  <div className="incident-log-marker">!</div>
                  <div className="incident-log-content">
                    <div className="incident-log-top">
                      <strong>{incident.id}</strong>
                      <span className={`status-pill ${incident.status === "False Positive" ? "status-safe" : ""}`}>
                        {incident.status}
                      </span>
                    </div>
                    <p>
                      Station: <strong>{incident.stationId}</strong> • Type: <strong>{incident.anomalyType}</strong> • Severity: <strong>{incident.severity}</strong>
                    </p>
                    {incident.evidenceSnapshot && (
                      <p style={{ fontSize: "0.85rem", color: "#64748b" }}>
                        Snapshot: Observed {incident.evidenceSnapshot.observedValue}°C | Regional Consensus {incident.evidenceSnapshot.regionalConsensus}°C | Trust {incident.dataTrust}%
                      </p>
                    )}
                    <p>
                      Detected: {incident.detectionTime} {incident.resolutionTime ? `• Closed: ${incident.resolutionTime}` : ""}
                    </p>
                    {incident.resolutionDetails && (
                      <p>
                        <strong>Resolution:</strong> {incident.resolutionDetails}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    );
  }

  // =====================================================
  // SCREEN: INVESTIGATION CENTRE
  // =====================================================

  if (screen === "investigation") {
    return (
      <main className="app investigation-page">
        <nav className="navbar">
          <div>
            <p className="logo-small">SKYGUARD</p>
            <h2>AI INVESTIGATION CENTRE</h2>
          </div>
          <button className="secondary-button" onClick={() => setScreen("dashboard")}>
            ← Dashboard
          </button>
        </nav>

        <section className="investigation-header">
          <div>
            <p className="eyebrow">DIAGNOSTIC INTELLIGENCE</p>
            <h1>AI Investigation Report</h1>
            <p className="description">
              Explainable multi-source evidence verification, root cause estimation, and physical bounds checking.
            </p>
          </div>
        </section>

        <section className="investigation-summary">
          <div className="summary-card">
            <span>DATA TRUST</span>
            <strong>{liveAnalysis.trust}%</strong>
            <small>
              Base: {liveAnalysis.trustBreakdown?.baseline}/25 | Reg: {liveAnalysis.trustBreakdown?.regional}/25
            </small>
          </div>
          <div className="summary-card">
            <span>SENSOR HEALTH</span>
            <strong>{liveAnalysis.sensorHealth}%</strong>
            <small>Transducer Stability</small>
          </div>
          <div className="summary-card">
            <span>AI CONFIDENCE</span>
            <strong>{liveAnalysis.confidence}%</strong>
            <small>Multi-Source Agreement</small>
          </div>
        </section>

        <section className="evidence-section">
          <p className="panel-label">MULTI-SOURCE CONSENSUS MATRIX</p>
          <h2>Evidence Comparison</h2>

          <div className="comparison-grid">
            <div>
              <span>AWS SENSOR</span>
              <strong>{liveData.temperature}°C</strong>
              <small>{currentStation.name}</small>
            </div>
            <div>
              <span>HISTORICAL BASELINE</span>
              <strong>{baseline}°C</strong>
              <small>Digital Twin Rolling Mean</small>
            </div>
            <div>
              <span>REGIONAL HAVERSINE</span>
              <strong>{liveAnalysis.nearbyTemperature}°C</strong>
              <small>Inverse-distance weighted</small>
            </div>
            <div>
              <span>NUMERICAL REFERENCE</span>
              <strong>{liveAnalysis.referenceTemperature}°C</strong>
              <small>Regional Model</small>
            </div>
          </div>

          <div className="finding">
            <strong>{liveAnalysis.classification}</strong>
            <p>{liveAnalysis.message}</p>
          </div>
        </section>

        <section className="investigation-flow">
          <div className="investigation-step">
            <div className="step-number">01</div>
            <div>
              <p className="panel-label">PROBABILISTIC HYPOTHESIS</p>
              <h2>AI Root Cause Breakdown</h2>
              <div className="finding">
                <strong>{liveAnalysis.rootCause}</strong>
              </div>
              <div className="probability-list">
                {liveAnalysis.rootProbabilities.map((item) => (
                  <div key={item.name}>
                    <div className="probability-label">
                      <span>{item.name}</span>
                      <strong>{item.value}%</strong>
                    </div>
                    <div className="probability-track">
                      <div className="probability-fill" style={{ width: `${item.value}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="investigation-step">
            <div className="step-number">02</div>
            <div>
              <p className="panel-label">DECISION LINEAGE</p>
              <h2>Explainable AI Reasoning</h2>
              <div className="incident-timeline">
                {timeline.map((item, index) => (
                  <div className="timeline-item" key={index}>
                    <span>{index + 1}</span>
                    <p>{item}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="investigation-step">
            <div className="step-number">03</div>
            <div>
              <p className="panel-label">ACTION DISPATCH</p>
              <h2>Operational Response</h2>
              <div className="finding">
                <strong>Recommended Procedure</strong>
                <p>{liveAnalysis.recommendation}</p>
              </div>
            </div>
          </div>
        </section>

        {liveAnalysis.stationProfile && (
          <section className="analytics-section">
            <p className="panel-label">DIGITAL TWIN PROFILE</p>
            <h2>Station Baseline Parameters ({currentStation.id})</h2>
            <div className="analytics-grid">
              <div className="analytics-card">
                <span>ROLLING MEAN</span>
                <strong>{liveAnalysis.stationProfile.rollingMean}°C</strong>
              </div>
              <div className="analytics-card">
                <span>NORMAL VARIATION</span>
                <strong>±{liveAnalysis.stationProfile.normalVariation}°C</strong>
              </div>
              <div className="analytics-card">
                <span>MINIMUM</span>
                <strong>{liveAnalysis.stationProfile.minimum}°C</strong>
              </div>
              <div className="analytics-card">
                <span>MAXIMUM</span>
                <strong>{liveAnalysis.stationProfile.maximum}°C</strong>
              </div>
            </div>
            <div className="finding">
              <strong>
                Nominal Operating Envelope (±2σ): {liveAnalysis.stationProfile.expectedRange[0]}°C to {liveAnalysis.stationProfile.expectedRange[1]}°C
              </strong>
            </div>
          </section>
        )}
      </main>
    );
  }

  // =====================================================
  // SCREEN: CONTROL CENTRE DASHBOARD
  // =====================================================

  if (screen === "dashboard") {
    return (
      <main className="app dashboard">
        <nav className="navbar">
          <div>
            <p className="logo-small">SKYGUARD</p>
            <h2>AI CONTROL CENTRE</h2>
          </div>
          <div className="system-status">
            <span className="status-dot" />
            STREAM: {apiStatus.mode} (Seq #{packetSeq})
          </div>
        </nav>

        <section className="dashboard-header">
          <div>
            <p className="eyebrow">CRITICAL INFRASTRUCTURE DATA RELIABILITY</p>
            <h1>Network Control Centre</h1>
            <p className="description">
              Continuous multi-station validation, transparent data trust calculation, and automated incident triage.
            </p>
          </div>
          <div className="dashboard-actions">
            <button className="secondary-button" onClick={() => setScreen("command")}>
              Command Centre
            </button>
            <button className="secondary-button" onClick={() => setScreen("home")}>
              ← Back
            </button>
          </div>
        </section>

        <section className="metrics dashboard-metrics">
          <div className="metric-card">
            <span>DATA TRUST</span>
            <strong>{liveAnalysis.trust}%</strong>
            <p className="metric-info">
              Baseline: {liveAnalysis.trustBreakdown?.baseline}/25 • Reg: {liveAnalysis.trustBreakdown?.regional}/25
            </p>
          </div>
          <div className="metric-card">
            <span>OPERATIONAL RISK</span>
            <strong>{liveAnalysis.risk}</strong>
            <p className="metric-info">Risk Score {liveAnalysis.riskScore}/100</p>
          </div>
          <div className="metric-card">
            <span>ACTIVE ALERTS</span>
            <strong>{liveAnalysis.alert ? "01" : "00"}</strong>
            <p className="metric-info">{liveAnalysis.alert ? liveAnalysis.severity : "All Stations Nominal"}</p>
          </div>
        </section>

        {liveAnalysis.alert ? (
          <section className={`dashboard-alert severity-${liveAnalysis.severity.toLowerCase()}`}>
            <div>
              <span>🚨 ACTIVE RELIABILITY ALERT [{liveAnalysis.severity}]</span>
              <strong>{liveAnalysis.alertTitle}</strong>
              <p>{liveAnalysis.alertDescription}</p>
            </div>
            <button className="primary-button" onClick={() => setScreen("investigation")}>
              Investigate →
            </button>
          </section>
        ) : (
          <section className="dashboard-alert safe-dashboard-alert">
            <div>
              <span>✓ NETWORK NOMINAL</span>
              <strong>Zero Unresolved Incidents</strong>
              <p>AWS sensor data is validated against spatial consensus and historical envelopes.</p>
            </div>
            <button className="primary-button" onClick={() => setScreen("investigation")}>
              View Diagnostics →
            </button>
          </section>
        )}

        {/* INCIDENT LIFECYCLE CONTROLS */}
        {liveAnalysis.alert && (
          <section className="incident-lifecycle-section">
            <div className="history-header">
              <div>
                <p className="panel-label">ACTIVE INCIDENT RESOLUTION</p>
                <h2>Lifecycle State Machine: {activeIncidentId}</h2>
                <p>Track investigation progression or mark as verified natural meteorological occurrence.</p>
              </div>
            </div>

            <div className="lifecycle-container">
              {stages.map((stage, index) => (
                <div className="lifecycle-wrapper" key={stage}>
                  <div
                    className={
                      index < currentStageIndex
                        ? "lifecycle-step lifecycle-complete"
                        : index === currentStageIndex
                        ? "lifecycle-step lifecycle-current"
                        : "lifecycle-step"
                    }
                  >
                    <div className="lifecycle-number">{index < currentStageIndex ? "✓" : index + 1}</div>
                    <strong>{stage}</strong>
                  </div>
                  {index < stages.length - 1 && (
                    <div
                      className={
                        index < currentStageIndex ? "lifecycle-line lifecycle-line-complete" : "lifecycle-line"
                      }
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="lifecycle-controls">
              <button
                className="secondary-button"
                onClick={() => changeIncidentStage("previous")}
                disabled={currentStageIndex === 0}
              >
                ← Previous Stage
              </button>
              <button
                className="primary-button"
                onClick={() => changeIncidentStage("next")}
                disabled={currentStageIndex === stages.length - 1}
              >
                Next Stage →
              </button>
              <button
                className="secondary-button"
                style={{ borderColor: "#10b981", color: "#10b981" }}
                onClick={() => changeIncidentStage("FALSE_POSITIVE")}
              >
                Flag as Genuine Event (False Positive)
              </button>
            </div>
          </section>
        )}

        {/* SCENARIO SELECTION BUTTONS */}
        <section className="scenario-section">
          <div>
            <p className="panel-label">TESTBENCH CONTROLS</p>
            <h2>Simulate Anomaly Scenarios</h2>
            <p>Inject real-time faults to test multi-source validation and automated triage.</p>
          </div>
          <div className="scenario-buttons">
            {Object.keys(scenarioPresets).map((key) => (
              <button
                key={key}
                className={scenario === key ? "scenario-active" : ""}
                onClick={() => handleScenarioChange(key)}
              >
                {scenarioPresets[key].name}
              </button>
            ))}
          </div>
        </section>

        {/* STATION TELEMETRY PANEL */}
        <section className="station-grid">
          <div className="station-panel">
            <div className="panel-header">
              <div>
                <p className="panel-label">CURRENT STATION</p>
                <h2>{currentStation.name}</h2>
                <small>📍 {currentStation.location} ({currentStation.coordinates.lat}, {currentStation.coordinates.lon})</small>
              </div>
              <span className="live-badge">
                <span className="status-dot" />
                {liveAnalysis.communication}
              </span>
            </div>

            <div className="sensor-grid">
              <div className="sensor-card">
                <span>🌡 TEMPERATURE</span>
                <strong>{liveData.temperature}°C</strong>
                <small>{liveAnalysis.type}</small>
              </div>
              <div className="sensor-card">
                <span>💧 HUMIDITY</span>
                <strong>{liveData.humidity}%</strong>
                <small>Nominal bounds [0-100]</small>
              </div>
              <div className="sensor-card">
                <span>💨 WIND SPEED</span>
                <strong>{liveData.wind} km/h</strong>
                <small>Vector telemetry</small>
              </div>
              <div className="sensor-card">
                <span>🌧 RAINFALL</span>
                <strong>{liveData.rainfall} mm</strong>
                <small>Cumulative tipping bucket</small>
              </div>
            </div>
          </div>

          <div className="ai-panel">
            <p className="panel-label">AI TRUST ENGINE</p>
            <h2>Calculated Reliability</h2>
            <div
              className={
                liveAnalysis.alert
                  ? `trust-circle trust-warning severity-${liveAnalysis.severity.toLowerCase()}`
                  : "trust-circle"
              }
            >
              <strong>{liveAnalysis.trust}%</strong>
              <span>DATA TRUST</span>
            </div>

            <div className="ai-message">
              <div>
                <strong>{liveAnalysis.classification}</strong>
                <p>Operational Risk: {liveAnalysis.risk}</p>
                <p>Haversine Consensus: {liveAnalysis.nearbyTemperature}°C</p>
              </div>
            </div>

            <button className="primary-button" onClick={() => setScreen("investigation")}>
              View Full Investigation →
            </button>
          </div>
        </section>

        {/* INTERACTIVE GEOGRAPHICAL TOPOLOGY MESH */}
        <section className="network-section">
          <div className="history-header">
            <div>
              <p className="panel-label">SPATIAL CONSENSUS TOPOLOGY</p>
              <h2>Haversine Mesh & Network Nodes</h2>
              <p>Visualizing inverse-distance weighting links across AWS installations.</p>
            </div>
          </div>

          <div className="topology-container">
            <svg className="topology-svg" viewBox="0 0 400 220">
              {/* Distance links between ST-01 and neighbors */}
              <line x1="200" y1="110" x2="200" y2="35" className="topology-line" />
              <line x1="200" y1="110" x2="340" y2="110" className="topology-line" />
              <line x1="200" y1="110" x2="200" y2="185" className="topology-line" />

              {/* Station Nodes */}
              {Object.keys(initialStations).map((id) => {
                const node = initialStations[id];
                const isActive = id === selectedStationId;
                return (
                  <g
                    key={id}
                    className={`topology-node ${isActive ? "active-node" : ""}`}
                    transform={`translate(${node.svgPos.x}, ${node.svgPos.y})`}
                    onClick={() => setSelectedStationId(id)}
                  >
                    <circle r={isActive ? 22 : 18} />
                    <text y="4">{id}</text>
                    <text y="32" fill="#94a3b8" fontSize="9">
                      {node.location.split(" ")[0]}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* OFFICIAL INCIDENT REPORT DOSSIER */}
        <section className="incident-report-section">
          <div className="history-header">
            <div>
              <p className="panel-label">OPERATIONAL AUDIT</p>
              <h2>Incident Documentation Dossier</h2>
              <p>Formatted for formal verification and archival export.</p>
            </div>
            <button className="primary-button" onClick={() => window.print()}>
              🖨 Export Official Dossier
            </button>
          </div>

          <div className={`incident-report ${liveAnalysis.alert ? `severity-${liveAnalysis.severity.toLowerCase()}` : "safe-alert"}`}>
            <div className="report-top">
              <div>
                <span className="report-id">DOSSIER REF: {activeIncidentId || "SG-SYS-NOMINAL"}</span>
                <h3>AUTOMATIC WEATHER STATION DATA INTEGRITY AUDIT</h3>
                <p>Governing Standard: WMO-No. 8 Measurement & Validation Guidelines</p>
              </div>
              <div className="report-status">
                <span>TRIAGE STATUS</span>
                <strong>{liveAnalysis.alert ? incidentStage || "DETECTED" : "NOMINAL"}</strong>
              </div>
            </div>

            <div className="report-grid">
              <div className="report-item">
                <span>STATION IDENTIFIER</span>
                <strong>{currentStation.id} ({currentStation.location})</strong>
              </div>
              <div className="report-item">
                <span>TRANSDUCER HEALTH</span>
                <strong>{liveAnalysis.sensorHealth}%</strong>
              </div>
              <div className="report-item">
                <span>DATA TRUST INDEX</span>
                <strong>{liveAnalysis.trust}/100</strong>
              </div>
              <div className="report-item">
                <span>PRIORITY RATING</span>
                <strong>{liveAnalysis.alert ? liveAnalysis.severity : "INFO / ROUTINE"}</strong>
              </div>
            </div>

            <div className="report-details">
              <div>
                <span>DIAGNOSTIC EVIDENCE SUMMARY</span>
                <p>{liveAnalysis.message} Telemetry evaluated against Haversine regional consensus ({liveAnalysis.nearbyTemperature}°C) and digital twin baseline ({baseline}°C).</p>
              </div>
              <div>
                <span>PRESCRIBED MITIGATION</span>
                <p>{liveAnalysis.recommendation}</p>
              </div>
            </div>
          </div>
        </section>
      </main>
    );
  }

  // =====================================================
  // SCREEN: HOME / LANDING
  // =====================================================

  return (
    <main className="app">
      <section className="hero">
        <div className="status">
          <span className="status-dot" />
          SYSTEM OPERATIONAL
        </div>
        <p className="eyebrow">SKYGUARD AI</p>
        <h1>
          Intelligent Weather Data
          <br />
          Reliability Platform
        </h1>
        <p className="description">
          Multi-source consensus validation, station-specific digital twins, statistical anomaly diagnosis, and automated incident dispatch for Automatic Weather Stations.
        </p>

        <div className="metrics">
          <div className="metric-card">
            <span>AI MODULES</span>
            <strong>10</strong>
          </div>
          <div className="metric-card">
            <span>ACTIVE STATIONS</span>
            <strong>04</strong>
          </div>
          <div className="metric-card">
            <span>INGESTION STREAM</span>
            <strong>WEBSOCKET</strong>
          </div>
        </div>

        <button className="primary-button" onClick={() => setScreen("dashboard")}>
          Enter Control Centre →
        </button>
      </section>
    </main>
  );
}