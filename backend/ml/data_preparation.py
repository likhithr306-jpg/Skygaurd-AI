import os
import pandas as pd


RAW_COLUMNS = [
    "year",
    "julian_day",
    "month",
    "day",
    "time_utc",
    "temperature",
    "pressure",
    "wind_speed",
    "wind_direction",
    "humidity",
    "delta_t",
]


def prepare_weather_data(input_path, output_path):
    """Load, clean and standardise AWS weather data."""

    data = pd.read_csv(
        input_path,
        sep=r"\s+",
        skiprows=2,
        header=None,
        names=RAW_COLUMNS,
        engine="python"
    )

    # Station ID from the dataset
    data["station_id"] = "ATN"

    # Convert time to a proper timestamp
    time_string = data["time_utc"].astype(str).str.zfill(4)

    data["timestamp"] = pd.to_datetime(
        data["year"].astype(str)
        + "-"
        + data["month"].astype(str).str.zfill(2)
        + "-"
        + data["day"].astype(str).str.zfill(2)
        + " "
        + time_string.str[:2]
        + ":"
        + time_string.str[2:],
        errors="coerce"
    )

    # Convert weather measurements to numbers
    for column in ["temperature", "humidity", "pressure"]:
        data[column] = pd.to_numeric(data[column], errors="coerce")

    # 444.0 means missing data in this AWS dataset
    data[["temperature", "humidity", "pressure"]] = (
        data[["temperature", "humidity", "pressure"]]
        .replace(444.0, pd.NA)
    )

    # Keep only the columns required by SKYGUARD AI
    clean_data = data[
        [
            "timestamp",
            "station_id",
            "temperature",
            "humidity",
            "pressure"
        ]
    ].copy()

    # Remove invalid timestamps
    clean_data = clean_data.dropna(subset=["timestamp"])

    # Remove duplicate observations
    clean_data = clean_data.drop_duplicates(
        subset=["station_id", "timestamp"]
    )

    # Sort by station and time
    clean_data = clean_data.sort_values(
        ["station_id", "timestamp"]
    ).reset_index(drop=True)

    # Create output folder
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    # Save cleaned data
    clean_data.to_csv(output_path, index=False)

    # Display summary
    print("\n===== SKYGUARD AI DATA PREPARATION =====")
    print(f"Number of records: {len(clean_data)}")
    print(f"Number of stations: {clean_data['station_id'].nunique()}")

    if len(clean_data) > 0:
        print(
            f"Date range: {clean_data['timestamp'].min()} "
            f"to {clean_data['timestamp'].max()}"
        )

    print("\nMissing values:")
    print(clean_data.isna().sum())

    print("\nFinal columns:")
    print(list(clean_data.columns))

    print(f"\nProcessed file saved to: {output_path}")

    return clean_data


if __name__ == "__main__":

    input_file = "data/raw/10min-atn202101q10.txt"
    output_file = "data/processed/clean_weather_data.csv"

    prepare_weather_data(input_file, output_file)