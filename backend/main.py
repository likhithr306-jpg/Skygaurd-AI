from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from typing import Dict, Any, List
from pathlib import Path
import asyncio
import json
import time
import os
import pandas as pd

from backend.models import AnalysisResponse, IncidentRecord
from backend.database import init_db, save_incident, get_all_incidents
from backend.engine import calculate_haversine, calculate_station_profile, detect_anomalies, compute_trust_and_risk

# Path resolution independent of terminal launch directory
BASE_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = str(BASE_DIR / "data" / "processed" / "clean_weather_data.csv")

ML_AVAILABLE = False
ML_ERROR_REASON = None

# Attempt importing ML suite from backend.ml
try:
    from backend.ml.basic_detectors import run_basic_detection
    from backend.ml.feature_engineering import create_features, prepare_ml_features
    from backend.ml.ml_anomaly_detector import train_anomaly_model, predict_anomalies
    from backend.ml.sensor_health import calculate_sensor_health
    from backend.ml.degradation_detector import calculate_degradation
    from backend.ml.data_recovery import recover_missing_values
    ML_AVAILABLE = True
    print("[SkyGuard Core] ML Suite loaded successfully from backend.ml")
except Exception as err:
    try:
        from src.basic_detectors import run_basic_detection
        from src.feature_engineering import create_features, prepare_ml_features
        from src.ml_anomaly_detector import train_anomaly_model, predict_anomalies
        from src.sensor_health import calculate_sensor_health
        from src.degradation_detector import calculate_degradation
        from src.data_recovery import recover_missing_values
        ML_AVAILABLE = True
        print("[SkyGuard Core] ML Suite loaded from src")
    except Exception as e:
        ML_AVAILABLE = False
        ML_ERROR_REASON = str(e)
        print(f"[SkyGuard Diagnostic] ML Import Failed: {e}")

app = FastAPI(
    title="SkyGuard AI Intelligence Core + ML Suite",
    description="Full-stack real-time telemetry streaming, spatial consensus, and ML degradation pipeline",
    version="3.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Multi-Station Geographic Registry
STATIONS = {
    "ST-01": {"id": "ST-01", "name": "Automatic Weather Station 01", "location": "Karnataka Demo Station", "coords": {"lat": 12.9716, "lon": 77.5946}, "baseHealth": 96, "refTemp": 28.5},
    "ST-02": {"id": "ST-02", "name": "North Regional AWS Node", "location": "North Network Node", "coords": {"lat": 13.0827, "lon": 77.5877}, "baseHealth": 94, "refTemp": 26.6},
    "ST-03": {"id": "ST-03", "name": "Central Plains AWS Node", "location": "Central Network Node", "coords": {"lat": 12.9250, "lon": 77.5898}, "baseHealth": 91, "refTemp": 29.3},
    "ST-04": {"id": "ST-04", "name": "South Hills AWS Node", "location": "South Network Node", "coords": {"lat": 12.8399, "lon": 77.6770}, "baseHealth": 83, "refTemp": 25.3},
}

# Live Telemetry State
STATION_STATES = {
    "ST-01": {"history": [27.8, 28.1, 28.4, 28.0, 28.5, 28.3, 28.6, 28.2, 28.4, 28.5], "current": {"temperature": 28.4, "humidity": 64.0, "wind": 12.0, "rainfall": 0.0}, "freshness": 98, "comm": "ONLINE", "scenario": "normal", "packetSeq": 1001},
    "ST-02": {"history": [26.2, 26.4, 26.5, 26.3, 26.6, 26.5, 26.7, 26.4, 26.6, 26.5], "current": {"temperature": 26.5, "humidity": 68.0, "wind": 10.0, "rainfall": 0.0}, "freshness": 96, "comm": "ONLINE", "scenario": "normal", "packetSeq": 1001},
    "ST-03": {"history": [29.0, 29.2, 29.1, 29.3, 29.4, 29.2, 29.5, 29.3, 29.4, 29.2], "current": {"temperature": 29.2, "humidity": 60.0, "wind": 14.0, "rainfall": 0.0}, "freshness": 97, "comm": "ONLINE", "scenario": "normal", "packetSeq": 1001},
    "ST-04": {"history": [25.1, 25.3, 25.0, 25.2, 25.4, 25.3, 25.5, 25.2, 25.4, 25.3], "current": {"temperature": 25.3, "humidity": 72.0, "wind": 8.0, "rainfall": 0.0}, "freshness": 95, "comm": "ONLINE", "scenario": "normal", "packetSeq": 1001},
}

class ConnectionManager:
    def __init__(self):
        self.active_connections: Dict[str, List[WebSocket]] = {}

    async def connect(self, station_id: str, websocket: WebSocket):
        await websocket.accept()
        if station_id not in self.active_connections:
            self.active_connections[station_id] = []
        self.active_connections[station_id].append(websocket)

    def disconnect(self, station_id: str, websocket: WebSocket):
        if station_id in self.active_connections:
            if websocket in self.active_connections[station_id]:
                self.active_connections[station_id].remove(websocket)

    async def broadcast_station(self, station_id: str, data: dict):
        if station_id in self.active_connections:
            dead = []
            for conn in self.active_connections[station_id]:
                try:
                    await conn.send_text(json.dumps(data))
                except Exception:
                    dead.append(conn)
            for d in dead:
                self.disconnect(station_id, d)

manager = ConnectionManager()

def compute_station_payload(station_id: str) -> dict:
    st = STATIONS[station_id]
    state = STATION_STATES[station_id]
    history = state["history"]
    curr_temp = state["current"]["temperature"]

    # Haversine spatial consensus calculation
    total_w, sum_w = 0.0, 0.0
    for sid, other in STATIONS.items():
        if sid == station_id:
            continue
        dist = max(0.5, calculate_haversine(st["coords"], other["coords"]))
        w = 1.0 / dist
        val = STATION_STATES[sid]["current"]["temperature"]
        sum_w += val * w
        total_w += w
    consensus_temp = round(sum_w / total_w, 2) if total_w > 0 else st["refTemp"]

    profile = calculate_station_profile(history, station_id)
    anomaly = detect_anomalies(history, curr_temp, profile, state["freshness"], state["comm"])

    trust, breakdown, risk_score, risk_level = compute_trust_and_risk(
        curr_temp, consensus_temp, st["refTemp"], profile, anomaly, state["freshness"], state["comm"], st["baseHealth"]
    )

    if not anomaly["anomalyDetected"]:
        root_cause = "No significant sensor anomaly detected"
        rec = "Continue normal automatic monitoring."
        pred = "Nominal operation. No failure vector detected."
        probs = [{"name": "Reliable Environmental Reading", "value": 96}, {"name": "Natural Micro-Variation", "value": 4}]
    else:
        root_cause = f"Suspected {anomaly['classification']} on transducer channel"
        rec = "Hold downstream weather publication. Validate against regional model."
        pred = "Predictive maintenance: calibration degradation or sensor jitter detected."
        probs = [{"name": "Transducer Malfunction", "value": 68}, {"name": "Electrical EMI", "value": 22}, {"name": "Actual Weather Event", "value": 10}]

    state["packetSeq"] += 1

    return {
        "stationId": station_id,
        "name": st["name"],
        "type": anomaly["primaryType"],
        "severity": anomaly["severity"],
        "sensorHealth": st["baseHealth"] if not anomaly["anomalyDetected"] else 55,
        "communication": state["comm"],
        "freshness": state["freshness"],
        "risk": risk_level,
        "riskScore": risk_score,
        "alert": anomaly["anomalyDetected"],
        "alertTitle": f"{anomaly['classification']} Alert" if anomaly["anomalyDetected"] else "No Active Anomaly",
        "alertDescription": anomaly["description"],
        "sensorData": state["current"],
        "history": history,
        "nearbyTemperature": consensus_temp,
        "referenceTemperature": st["refTemp"],
        "trust": trust,
        "trustBreakdown": breakdown,
        "confidence": anomaly["confidence"],
        "classification": anomaly["classification"],
        "rootCause": root_cause,
        "recommendation": rec,
        "prediction": pred,
        "message": f"Real-time stream validated. Haversine consensus: {consensus_temp}°C.",
        "rootProbabilities": probs,
        "stationProfile": profile,
        "packetSeq": state["packetSeq"],
        "timestamp": time.time(),
        "mlIntegration": "ACTIVE" if ML_AVAILABLE else "STANDALONE"
    }

async def iot_simulation_broadcaster():
    while True:
        await asyncio.sleep(3.0)
        for station_id in STATIONS.keys():
            state = STATION_STATES[station_id]
            if state["scenario"] == "normal":
                import random
                delta = round(random.uniform(-0.15, 0.15), 2)
                new_t = round(28.4 + delta, 1)
                state["current"]["temperature"] = new_t
                state["history"][-1] = new_t
            payload = compute_station_payload(station_id)
            await manager.broadcast_station(station_id, payload)

@app.on_event("startup")
async def startup_event():
    init_db()
    asyncio.create_task(iot_simulation_broadcaster())

# --- Core Platform Endpoints ---

@app.get("/health")
def health_check():
    dataset_exists = os.path.exists(DATA_PATH)
    return {
        "status": "ONLINE",
        "version": "3.0.0",
        "dataset_found": dataset_exists,
        "dataset_path": DATA_PATH,
        "ml_modules_loaded": ML_AVAILABLE,
        "import_error": ML_ERROR_REASON
    }

@app.get("/stations")
def get_stations():
    return list(STATIONS.values())

@app.get("/analyse/{station_id}", response_model=AnalysisResponse)
def analyse_station(station_id: str):
    if station_id not in STATIONS:
        raise HTTPException(status_code=404, detail="Station not found")
    return compute_station_payload(station_id)

@app.post("/scenario")
async def set_scenario(payload: Dict[str, Any]):
    station_id = payload.get("stationId", "ST-01")
    scenario = payload.get("scenario", "normal")
    if station_id not in STATION_STATES:
        raise HTTPException(status_code=404, detail="Station not found")

    state = STATION_STATES[station_id]
    state["scenario"] = scenario
    
    if scenario == "spike":
        state["current"]["temperature"] = 42.7
        state["history"][-1] = 42.7
        state["comm"] = "ONLINE"
        state["freshness"] = 96
    elif scenario == "drift":
        state["current"]["temperature"] = 33.2
        state["history"] = [27.5, 27.8, 28.2, 28.7, 29.3, 30.0, 30.7, 31.4, 32.1, 33.2]
        state["comm"] = "ONLINE"
        state["freshness"] = 97
    elif scenario == "frozen":
        state["history"] = [28.4] * 10
        state["current"]["temperature"] = 28.4
        state["freshness"] = 42
        state["comm"] = "UNSTABLE"
    elif scenario == "noise":
        state["history"] = [28.1, 35.0, 24.3, 38.1, 27.0, 36.4, 25.6, 34.8, 26.9, 34.6]
        state["current"]["temperature"] = 34.6
        state["comm"] = "ONLINE"
        state["freshness"] = 95
    else:
        state["history"] = [27.8, 28.1, 28.4, 28.0, 28.5, 28.3, 28.6, 28.2, 28.4, 28.5]
        state["current"]["temperature"] = 28.4
        state["freshness"] = 98
        state["comm"] = "ONLINE"

    updated_payload = compute_station_payload(station_id)
    await manager.broadcast_station(station_id, updated_payload)
    return {"status": "SUCCESS", "stationId": station_id, "scenario": scenario}

@app.websocket("/ws/telemetry/{station_id}")
async def websocket_telemetry_endpoint(websocket: WebSocket, station_id: str):
    if station_id not in STATIONS:
        await websocket.close(code=1008)
        return

    await manager.connect(station_id, websocket)
    initial_payload = compute_station_payload(station_id)
    await websocket.send_text(json.dumps(initial_payload))

    try:
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text(json.dumps({"type": "pong", "time": time.time()}))
    except WebSocketDisconnect:
        manager.disconnect(station_id, websocket)

@app.get("/incidents")
def fetch_incidents():
    return get_all_incidents()

@app.post("/incidents")
def record_incident(incident: IncidentRecord):
    save_incident(incident.dict())
    return {"status": "SAVED", "id": incident.id}

# --- ML & Self-Healing Pipeline Endpoints ---

@app.get("/data")
def get_weather_data():
    if not os.path.exists(DATA_PATH):
        raise HTTPException(status_code=404, detail=f"Dataset not found at: {DATA_PATH}")
    df = pd.read_csv(DATA_PATH)
    return {
        "records": len(df),
        "stations": df["station_id"].unique().tolist(),
        "data": df.head(10).to_dict(orient="records")
    }

@app.get("/data/ml-anomalies")
def get_ml_anomalies():
    if not ML_AVAILABLE:
        raise HTTPException(status_code=503, detail=f"ML module import offline: {ML_ERROR_REASON}")
    if not os.path.exists(DATA_PATH):
        raise HTTPException(status_code=503, detail=f"Weather dataset missing at: {DATA_PATH}")

    df = pd.read_csv(DATA_PATH)
    featured_data = create_features(df)
    ml_features = prepare_ml_features(featured_data)
    model, scaler = train_anomaly_model(ml_features)
    predictions = predict_anomalies(model, scaler, ml_features, original_data=featured_data)
    anomaly_count = int(predictions["is_anomaly"].sum())
    return {
        "total_records": len(predictions),
        "anomaly_count": anomaly_count,
        "normal_count": len(predictions) - anomaly_count,
        "anomalies": predictions[predictions["is_anomaly"]].head(50).to_dict(orient="records")
    }

@app.get("/sensor-health")
def get_sensor_health():
    if not ML_AVAILABLE:
        raise HTTPException(status_code=503, detail=f"ML module import offline: {ML_ERROR_REASON}")
    if not os.path.exists(DATA_PATH):
        raise HTTPException(status_code=503, detail=f"Weather dataset missing at: {DATA_PATH}")

    df = pd.read_csv(DATA_PATH)
    basic_result = run_basic_detection(df)
    featured_data = create_features(df)
    ml_features = prepare_ml_features(featured_data)
    model, scaler = train_anomaly_model(ml_features)
    ml_predictions = predict_anomalies(model, scaler, ml_features, original_data=featured_data)
    missing_count = int(df[["temperature", "humidity", "pressure"]].isna().sum().sum())
    basic_anomaly_count = len(basic_result["findings"])
    ml_anomaly_count = int(ml_predictions["is_anomaly"].sum())
    health = calculate_sensor_health(missing_count, basic_anomaly_count, ml_anomaly_count, degradation_score=0)
    return {
        "missing_count": missing_count,
        "basic_anomaly_count": basic_anomaly_count,
        "ml_anomaly_count": ml_anomaly_count,
        "health": health
    }

@app.get("/sensor-degradation")
def get_sensor_degradation():
    if not ML_AVAILABLE:
        raise HTTPException(status_code=503, detail=f"ML module import offline: {ML_ERROR_REASON}")
    if not os.path.exists(DATA_PATH):
        raise HTTPException(status_code=503, detail=f"Weather dataset missing at: {DATA_PATH}")

    df = pd.read_csv(DATA_PATH)
    featured_data = create_features(df)
    ml_features = prepare_ml_features(featured_data)
    model, scaler = train_anomaly_model(ml_features)
    predictions = predict_anomalies(model, scaler, ml_features, original_data=featured_data)
    anomaly_flags = predictions["is_anomaly"].tolist()
    return calculate_degradation(anomaly_flags)

@app.get("/recover")
def recover_weather_data():
    if not ML_AVAILABLE:
        raise HTTPException(status_code=503, detail=f"ML module import offline: {ML_ERROR_REASON}")
    if not os.path.exists(DATA_PATH):
        raise HTTPException(status_code=503, detail=f"Weather dataset missing at: {DATA_PATH}")

    df = pd.read_csv(DATA_PATH)
    recovered_data, recovery_report = recover_missing_values(df)
    return {
        "original_missing": int(df[["temperature", "humidity", "pressure"]].isna().sum().sum()),
        "remaining_missing": int(recovered_data[["temperature", "humidity", "pressure"]].isna().sum().sum()),
        "total_recovered": sum(item["recovered"] for item in recovery_report),
        "recovery_report": recovery_report
    }