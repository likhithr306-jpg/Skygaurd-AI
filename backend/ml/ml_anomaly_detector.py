import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler
import joblib


def train_anomaly_model(features, contamination=0.05):
    scaler = StandardScaler()
    scaled_features = scaler.fit_transform(features)

    model = IsolationForest(
        n_estimators=200,
        contamination=contamination,
        random_state=42
    )

    model.fit(scaled_features)

    return model, scaler


def predict_anomalies(model, scaler, features, original_data=None):
    scaled_features = scaler.transform(features)

    predictions = model.predict(scaled_features)
    scores = model.decision_function(scaled_features)

    results = pd.DataFrame({
        "anomaly_prediction": predictions,
        "anomaly_score": scores
    })

    results["is_anomaly"] = results["anomaly_prediction"] == -1

    if original_data is not None:
        results.insert(0, "station_id", original_data["station_id"].values)
        results.insert(0, "timestamp", original_data["timestamp"].values)

    return results

def save_model(model, scaler):
    joblib.dump(model, "models/isolation_forest.pkl")
    joblib.dump(scaler, "models/feature_scaler.pkl")