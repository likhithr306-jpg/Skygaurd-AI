def calculate_degradation(anomaly_flags, split_ratio=0.5):
    total = len(anomaly_flags)

    if total < 2:
        return {
            "degradation_score": 0.0,
            "degradation_detected": False,
            "reason": "Not enough observations"
        }

    split_index = int(total * split_ratio)

    early_period = anomaly_flags[:split_index]
    recent_period = anomaly_flags[split_index:]

    early_rate = sum(early_period) / len(early_period)
    recent_rate = sum(recent_period) / len(recent_period)

    increase = recent_rate - early_rate

    degradation_score = max(0.0, min(100.0, increase * 100))

    degradation_detected = increase >= 0.10

    if degradation_detected:
        reason = (
            f"Anomaly rate increased from "
            f"{early_rate * 100:.1f}% to {recent_rate * 100:.1f}%"
        )
    else:
        reason = (
            f"No significant degradation: anomaly rate changed from "
            f"{early_rate * 100:.1f}% to {recent_rate * 100:.1f}%"
        )

    return {
        "degradation_score": round(degradation_score, 2),
        "degradation_detected": degradation_detected,
        "early_anomaly_rate": round(early_rate, 4),
        "recent_anomaly_rate": round(recent_rate, 4),
        "reason": reason
    }