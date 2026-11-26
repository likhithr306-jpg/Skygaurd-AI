from pydantic import BaseModel, Field
from typing import List, Dict, Optional, Any

class SensorReading(BaseModel):
    temperature: float
    humidity: float
    wind: float = 12.0
    rainfall: float = 0.0

class StationProfile(BaseModel):
    stationId: str
    parameter: str = "temperature"
    sampleCount: int
    rollingMean: float
    minimum: float
    maximum: float
    standardDeviation: float
    normalVariation: float
    expectedRange: List[float]

class AnomalyScores(BaseModel):
    spike: int
    drift: int
    frozen: int
    noise: int

class AnomalyResult(BaseModel):
    anomalyDetected: bool
    primaryType: str
    classification: str
    severity: str
    confidence: int
    scores: AnomalyScores
    severityScore: int
    description: str

class TrustBreakdown(BaseModel):
    baseline: int
    regional: int
    reference: int
    freshness: int
    communication: int

class RootCauseProbability(BaseModel):
    name: str
    value: int

class RootCauseAnalysis(BaseModel):
    rootCause: str
    recommendation: str
    prediction: str
    probabilities: List[RootCauseProbability]

class AnalysisResponse(BaseModel):
    stationId: str
    name: str
    type: str
    severity: str
    sensorHealth: int
    communication: str
    freshness: int
    risk: str
    riskScore: int
    alert: bool
    alertTitle: str
    alertDescription: str
    sensorData: SensorReading
    history: List[float]
    nearbyTemperature: float
    referenceTemperature: float
    trust: int
    trustBreakdown: TrustBreakdown
    confidence: int
    classification: str
    rootCause: str
    recommendation: str
    prediction: str
    message: str
    rootProbabilities: List[RootCauseProbability]
    stationProfile: Optional[StationProfile] = None

class IncidentRecord(BaseModel):
    id: str
    stationId: str
    anomalyType: str
    severity: str
    dataTrust: int
    status: str
    detectionTime: str
    resolutionTime: Optional[str] = None
    resolutionDetails: Optional[str] = None
    evidenceSnapshot: Dict[str, Any]