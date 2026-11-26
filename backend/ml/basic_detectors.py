import pandas as pd
import numpy as np


# Configurable physical limits
DEFAULT_LIMITS = {
    "temperature": (-90, 60),
    "humidity": (0, 100),
    "pressure": (800, 1100),
}


def detect_missing(data):
    """Detect missing weather observations."""

    findings = []

    for parameter in ["temperature", "humidity", "pressure"]:
        missing_rows = data[data[parameter].isna()]

        for index, row in missing_rows.iterrows():
            findings.append({
                "type": "missing",
                "parameter": parameter,
                "severity": "high",
                "timestamp": str(row["timestamp"]),
                "reason": "Weather observation is missing"
            })

    return findings


def detect_invalid_range(data, limits=None):
    """Detect physically unreasonable values."""

    limits = limits or DEFAULT_LIMITS
    findings = []

    for parameter, (minimum, maximum) in limits.items():

        invalid_rows = data[
            (data[parameter].notna())
            & (
                (data[parameter] < minimum)
                | (data[parameter] > maximum)
            )
        ]

        for index, row in invalid_rows.iterrows():
            findings.append({
                "type": "invalid_range",
                "parameter": parameter,
                "severity": "high",
                "timestamp": str(row["timestamp"]),
                "reason": (
                    f"Value {row[parameter]} is outside "
                    f"allowed range {minimum} to {maximum}"
                )
            })

    return findings


def detect_frozen(data, min_consecutive=24):
    findings = []

    for parameter in ["temperature", "humidity", "pressure"]:
        values = data[parameter]

        run_start = None
        previous_value = None

        for index, value in values.items():

            if pd.isna(value):
                run_start = None
                previous_value = None
                continue

            if value == previous_value:
                if run_start is None:
                    run_start = index - 1

                run_length = index - run_start + 1

                if run_length == min_consecutive:
                    findings.append({
                        "type": "frozen",
                        "parameter": parameter,
                        "severity": "medium",
                        "timestamp": str(data.loc[index, "timestamp"]),
                        "reason": (
                            f"Same value repeated for "
                            f"{run_length} consecutive readings"
                        )
                    })
            else:
                run_start = index
                previous_value = value

    return findings

def detect_spike(data, thresholds=None):
    """Detect sudden changes using rate of change."""

    thresholds = thresholds or {
        "temperature": 5.0,
        "humidity": 15.0,
        "pressure": 5.0,
    }

    findings = []

    for parameter, threshold in thresholds.items():

        change = data[parameter].diff().abs()

        spike_rows = data[
            (change > threshold)
            & data[parameter].notna()
        ]

        for index, row in spike_rows.iterrows():
            findings.append({
                "type": "spike",
                "parameter": parameter,
                "severity": "high",
                "timestamp": str(row["timestamp"]),
                "reason": (
                    f"Rapid change of {change.loc[index]:.2f} "
                    f"exceeds threshold {threshold}"
                )
            })

    return findings


def detect_noise(data, window=5, std_multiplier=6):
    findings = []

    thresholds = {
        "temperature": 2.0,
        "humidity": 8.0,
        "pressure": 1.0,
    }

    for parameter, threshold in thresholds.items():
        changes = data[parameter].diff().abs()

        noisy_rows = data[
            (changes > threshold)
            & data[parameter].notna()
            & changes.notna()
        ]

        for index, row in noisy_rows.iterrows():
            findings.append({
                "type": "noise",
                "parameter": parameter,
                "severity": "medium",
                "timestamp": str(row["timestamp"]),
                "reason": (
                    f"Rapid fluctuation of {changes.loc[index]:.2f} "
                    f"exceeds noise threshold {threshold}"
                )
            })

    return findings


def detect_communication_gap(data, expected_minutes=10):
    """Detect gaps between expected observations."""

    findings = []

    timestamps = pd.to_datetime(data["timestamp"])

    gaps = timestamps.diff().dt.total_seconds() / 60

    gap_rows = data[
        gaps > expected_minutes
    ]

    for index, row in gap_rows.iterrows():

        findings.append({
            "type": "communication_gap",
            "parameter": "all",
            "severity": "high",
            "timestamp": str(row["timestamp"]),
            "reason": (
                f"Time gap of {gaps.loc[index]:.0f} minutes "
                f"between observations"
            )
        })

    return findings


def run_basic_detection(data):
    """Run all basic detectors and return combined findings."""

    findings = []

    findings.extend(detect_missing(data))
    findings.extend(detect_invalid_range(data))
    findings.extend(detect_frozen(data))
    findings.extend(detect_spike(data))
    findings.extend(detect_noise(data))
    findings.extend(detect_communication_gap(data))

    return {
        "anomaly_detected": len(findings) > 0,
        "findings": findings
    }