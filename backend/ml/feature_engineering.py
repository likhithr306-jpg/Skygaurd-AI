import pandas as pd


def create_features(data, rolling_window=6):
    df = data.copy()

    # Make sure timestamp is datetime
    df["timestamp"] = pd.to_datetime(df["timestamp"])

    # Sort by station and time
    df = df.sort_values(["station_id", "timestamp"]).reset_index(drop=True)

    parameters = ["temperature", "humidity", "pressure"]

    # Change between consecutive readings
    for parameter in parameters:
        df[f"{parameter}_change"] = (
            df.groupby("station_id")[parameter].diff()
        )

    # Rolling statistics
    for parameter in parameters:
        grouped = df.groupby("station_id")[parameter]

        df[f"{parameter}_rolling_mean"] = (
            grouped.transform(
                lambda x: x.rolling(rolling_window, min_periods=1).mean()
            )
        )

        df[f"{parameter}_rolling_std"] = (
            grouped.transform(
                lambda x: x.rolling(rolling_window, min_periods=2).std()
            )
        )

    return df
def prepare_ml_features(data):
    feature_columns = [
        "temperature",
        "humidity",
        "pressure",
        "temperature_change",
        "humidity_change",
        "pressure_change",
        "temperature_rolling_mean",
        "humidity_rolling_mean",
        "pressure_rolling_mean",
        "temperature_rolling_std",
        "humidity_rolling_std",
        "pressure_rolling_std",
    ]

    features = data[feature_columns].copy()

    # Replace infinite values with missing values
    features = features.replace([float("inf"), float("-inf")], pd.NA)

    # Fill missing values using nearby observations
    features = features.ffill().bfill()

    return features