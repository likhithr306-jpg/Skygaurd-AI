import pandas as pd
import numpy as np


def inject_spike(data, parameter="temperature", index=100, magnitude=15):
    modified = data.copy()

    original_value = modified.loc[index, parameter]

    if pd.isna(original_value):
        raise ValueError("Selected index contains a missing value.")

    modified.loc[index, parameter] = original_value + magnitude

    metadata = {
        "scenario": "temperature_spike" if parameter == "temperature" else f"{parameter}_spike",
        "parameter": parameter,
        "start_index": index,
        "severity": "high"
    }

    return modified, metadata


def inject_drop(data, parameter="temperature", index=100, magnitude=15):
    modified = data.copy()

    original_value = modified.loc[index, parameter]

    if pd.isna(original_value):
        raise ValueError("Selected index contains a missing value.")

    modified.loc[index, parameter] = original_value - magnitude

    metadata = {
        "scenario": f"{parameter}_drop",
        "parameter": parameter,
        "start_index": index,
        "severity": "high"
    }

    return modified, metadata


def inject_frozen(data, parameter="humidity", start_index=100, duration=5):
    modified = data.copy()

    end_index = min(start_index + duration, len(modified))

    original_value = modified.loc[start_index, parameter]

    if pd.isna(original_value):
        raise ValueError("Selected index contains a missing value.")

    modified.loc[start_index:end_index - 1, parameter] = original_value

    metadata = {
        "scenario": f"{parameter}_frozen",
        "parameter": parameter,
        "start_index": start_index,
        "duration": end_index - start_index,
        "severity": "medium"
    }

    return modified, metadata


def inject_drift(data, parameter="pressure", start_index=100, duration=20, drift_step=0.5):
    modified = data.copy()

    end_index = min(start_index + duration, len(modified))

    original_value = modified.loc[start_index, parameter]

    if pd.isna(original_value):
        raise ValueError("Selected index contains a missing value.")

    for i, row_index in enumerate(range(start_index, end_index)):
        modified.loc[row_index, parameter] = original_value + (i * drift_step)

    metadata = {
        "scenario": f"{parameter}_drift",
        "parameter": parameter,
        "start_index": start_index,
        "duration": end_index - start_index,
        "drift_step": drift_step,
        "severity": "medium"
    }

    return modified, metadata


def inject_noise(data, parameter="temperature", start_index=100, duration=20, noise_std=3):
    modified = data.copy()

    end_index = min(start_index + duration, len(modified))

    rng = np.random.default_rng(42)

    for row_index in range(start_index, end_index):
        original_value = modified.loc[row_index, parameter]

        if not pd.isna(original_value):
            noise = rng.normal(0, noise_std)
            modified.loc[row_index, parameter] = original_value + noise

    metadata = {
        "scenario": f"{parameter}_noise",
        "parameter": parameter,
        "start_index": start_index,
        "duration": end_index - start_index,
        "noise_std": noise_std,
        "severity": "medium"
    }

    return modified, metadata


def inject_missing(data, parameter="temperature", start_index=100, duration=5):
    modified = data.copy()

    end_index = min(start_index + duration, len(modified))

    modified.loc[start_index:end_index - 1, parameter] = np.nan

    metadata = {
        "scenario": f"{parameter}_missing",
        "parameter": parameter,
        "start_index": start_index,
        "duration": end_index - start_index,
        "severity": "high"
    }

    return modified, metadata


def simulate_genuine_event(data, start_index=100, duration=12):
    """
    Simulate a coordinated meteorological event.

    Temperature decreases while humidity increases and
    pressure decreases gradually.
    """

    modified = data.copy()

    end_index = min(start_index + duration, len(modified))

    for i, row_index in enumerate(range(start_index, end_index)):

        temperature = modified.loc[row_index, "temperature"]
        humidity = modified.loc[row_index, "humidity"]
        pressure = modified.loc[row_index, "pressure"]

        if not pd.isna(temperature):
            modified.loc[row_index, "temperature"] = temperature - (i * 0.4)

        if not pd.isna(humidity):
            modified.loc[row_index, "humidity"] = humidity + (i * 0.8)

        if not pd.isna(pressure):
            modified.loc[row_index, "pressure"] = pressure - (i * 0.7)

    metadata = {
        "scenario": "genuine_meteorological_event",
        "parameters": [
            "temperature",
            "humidity",
            "pressure"
        ],
        "start_index": start_index,
        "duration": end_index - start_index,
        "description": "Coordinated multi-parameter weather change",
        "severity": "high"
    }

    return modified, metadata