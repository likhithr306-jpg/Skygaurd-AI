import pandas as pd


def recover_missing_values(data):
    recovered = data.copy()

    parameters = [
        "temperature",
        "humidity",
        "pressure"
    ]

    recovery_report = []

    for parameter in parameters:
        missing_before = recovered[parameter].isna().sum()

        if missing_before > 0:
            recovered[parameter] = (
                recovered.groupby("station_id")[parameter]
                .transform(lambda x: x.interpolate(method="linear"))
            )

            # Handle missing values at the beginning or end
            recovered[parameter] = (
                recovered.groupby("station_id")[parameter]
                .transform(lambda x: x.ffill().bfill())
            )

        missing_after = recovered[parameter].isna().sum()

        recovery_report.append({
            "parameter": parameter,
            "missing_before": int(missing_before),
            "missing_after": int(missing_after),
            "recovered": int(missing_before - missing_after)
        })

    return recovered, recovery_report