def calculate_sensor_health(
    missing_count=0,
    basic_anomaly_count=0,
    ml_anomaly_count=0,
    degradation_score=0
):
    health = 100.0

    # Missing observations
    health -= min(missing_count * 1.0, 30)

    # Basic quality anomalies
    health -= min(basic_anomaly_count * 1.5, 30)

    # ML anomalies
    health -= min(ml_anomaly_count * 1.0, 25)

    # Sensor degradation
    health -= min(degradation_score, 25)

    health = max(0.0, min(100.0, health))

    if health >= 80:
        status = "healthy"
    elif health >= 60:
        status = "warning"
    else:
        status = "critical"

    return {
        "health_score": round(health, 2),
        "status": status
    }