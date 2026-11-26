import math
from typing import List, Dict, Any

def calculate_haversine(c1: Dict[str, float], c2: Dict[str, float]) -> float:
    r = 6371.0
    d_lat = math.radians(c2["lat"] - c1["lat"])
    d_lon = math.radians(c2["lon"] - c1["lon"])
    a = (math.sin(d_lat / 2) ** 2 +
         math.cos(math.radians(c1["lat"])) * math.cos(math.radians(c2["lat"])) * math.sin(d_lon / 2) ** 2)
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return r * c

def calculate_station_profile(history: List[float], station_id: str = "ST-01"):
    if len(history) < 2:
        return None
    vals = history[:-1]
    n = len(vals)
    mean = sum(vals) / n
    variance = sum((v - mean) ** 2 for v in vals) / (n - 1 if n > 1 else 1)
    std = math.sqrt(variance)
    return {
        "stationId": station_id,
        "parameter": "temperature",
        "sampleCount": n,
        "rollingMean": round(mean, 2),
        "minimum": round(min(vals), 2),
        "maximum": round(max(vals), 2),
        "standardDeviation": round(std, 2),
        "normalVariation": round(std, 2),
        "expectedRange": [round(mean - 2 * std, 2), round(mean + 2 * std, 2)],
    }

def detect_anomalies(history: List[float], current_value: float, profile: Dict[str, Any], freshness: int, communication: str):
    if not profile or not history:
        return {
            "anomalyDetected": False, "primaryType": "NORMAL", "classification": "Normal Behaviour",
            "severity": "INFO", "confidence": 96, "scores": {"spike": 0, "drift": 0, "frozen": 0, "noise": 0},
            "severityScore": 0, "description": "Readings nominal."
        }

    mean = profile["rollingMean"]
    std = max(profile["standardDeviation"], 0.25)
    z_score = abs(current_value - mean) / std

    # Spike
    spike = 0
    if current_value < profile["expectedRange"][0] or current_value > profile["expectedRange"][1]:
        spike = min(100, round(z_score * 18))

    # Drift (OLS slope across last 6 readings)
    drift = 0
    window = history[-6:]
    if len(window) >= 4:
        x_bar = (len(window) - 1) / 2
        y_bar = sum(window) / len(window)
        num = sum((i - x_bar) * (y - y_bar) for i, y in enumerate(window))
        den = sum((i - x_bar) ** 2 for i in range(len(window)))
        slope = num / den if den != 0 else 0
        total_drift = abs(slope * (len(window) - 1))
        if abs(slope) > 0.35 and total_drift > 1.8:
            drift = min(100, round(total_drift * 18))

    # Frozen
    frozen = 0
    diffs = [abs(history[i] - history[i - 1]) for i in range(1, len(history))]
    mean_diff = sum(diffs) / len(diffs) if diffs else 1.0
    zero_diffs = sum(1 for d in diffs if d < 0.001)
    if zero_diffs >= len(history) - 2 or mean_diff < 0.02:
        frozen = 96 if (freshness < 60 or communication == "UNSTABLE") else 88

    # Noise
    noise = 0
    reversals = 0
    for i in range(2, len(history)):
        d1 = history[i - 1] - history[i - 2]
        d2 = history[i] - history[i - 1]
        if d1 * d2 < -0.15:
            reversals += 1
    if reversals >= 3 and profile["standardDeviation"] > 2.0:
        noise = min(100, round(reversals * 15 + profile["standardDeviation"] * 12))

    scores = {"spike": max(0, spike), "drift": max(0, drift), "frozen": max(0, frozen), "noise": max(0, noise)}
    highest = max(scores.values())
    detected = highest >= 50

    if not detected:
        return {
            "anomalyDetected": False, "primaryType": "NORMAL", "classification": "Normal Behaviour",
            "severity": "INFO", "confidence": 96, "scores": scores, "severityScore": 0,
            "description": "All validation sources agree with AWS telemetry."
        }

    if scores["spike"] == highest:
        return {
            "anomalyDetected": True, "primaryType": "SUDDEN SPIKE", "classification": "Sudden Temperature Spike",
            "severity": "CRITICAL" if highest > 85 else "HIGH",
            "confidence": min(98, 80 + round(highest * 0.18)), "scores": scores, "severityScore": highest,
            "description": "Sudden deviation strongly inconsistent with baseline and regional consensus."
        }
    elif scores["drift"] == highest:
        return {
            "anomalyDetected": True, "primaryType": "GRADUAL DRIFT", "classification": "Gradual Sensor Drift",
            "severity": "HIGH" if highest > 80 else "MEDIUM",
            "confidence": min(95, 78 + round(highest * 0.16)), "scores": scores, "severityScore": highest,
            "description": "Progressive deviation indicates calibration decay or sensor aging."
        }
    elif scores["frozen"] == highest:
        return {
            "anomalyDetected": True, "primaryType": "FROZEN / STUCK", "classification": "Frozen or Stuck Sensor",
            "severity": "CRITICAL",
            "confidence": min(96, 80 + round(highest * 0.15)), "scores": scores, "severityScore": highest,
            "description": "Repeated identical values indicate ADC lockup or telemetry loop."
        }
    else:
        return {
            "anomalyDetected": True, "primaryType": "HIGH SENSOR NOISE", "classification": "High Sensor Noise",
            "severity": "MEDIUM",
            "confidence": min(94, 76 + round(highest * 0.17)), "scores": scores, "severityScore": highest,
            "description": "High-frequency oscillations indicate electrical interference or wiring instability."
        }

def compute_trust_and_risk(current_val: float, reg_val: float, ref_val: float, profile: Dict[str, Any], anomaly: Dict[str, Any], freshness: int, comm: str, base_health: int):
    # Trust Breakdown
    b_score = max(0, round(25 - min(25, abs(current_val - profile["rollingMean"]) * 3.5)))
    r_score = max(0, round(25 - min(25, abs(current_val - reg_val) * 2.8)))
    m_score = max(0, round(20 - min(20, abs(current_val - ref_val) * 2.2)))
    f_score = round((freshness / 100) * 15)
    c_score = 15 if comm == "ONLINE" else (7 if comm == "UNSTABLE" else 0)

    total_trust = b_score + r_score + m_score + f_score + c_score
    if anomaly["anomalyDetected"]:
        total_trust = max(10, total_trust - round(anomaly["severityScore"] * 0.35))
    total_trust = min(99, max(10, total_trust))

    breakdown = {"baseline": b_score, "regional": r_score, "reference": m_score, "freshness": f_score, "communication": c_score}

    # Operational Risk
    risk_score = 12
    if anomaly["anomalyDetected"]:
        risk_score += anomaly["severityScore"] * 0.45
    risk_score += (100 - total_trust) * 0.35 + (100 - base_health) * 0.15
    if freshness < 70:
        risk_score += 10
    if comm == "UNSTABLE":
        risk_score += 12
    bounded_risk = max(5, min(95, round(risk_score)))

    risk_level = "LOW"
    if bounded_risk >= 80:
        risk_level = "CRITICAL"
    elif bounded_risk >= 65:
        risk_level = "HIGH"
    elif bounded_risk >= 45:
        risk_level = "MEDIUM"

    return total_trust, breakdown, bounded_risk, risk_level