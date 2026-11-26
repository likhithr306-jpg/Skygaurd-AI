import sqlite3
import json
from typing import List, Dict, Any, Optional

DB_FILE = "skyguard.db"

def init_db():
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    
    # Telemetry table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS telemetry (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            station_id TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            temperature REAL,
            humidity REAL,
            trust INTEGER,
            anomaly_type TEXT
        )
    """)
    
    # Incidents table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS incidents (
            id TEXT PRIMARY KEY,
            station_id TEXT,
            anomaly_type TEXT,
            severity TEXT,
            trust INTEGER,
            status TEXT,
            detection_time TEXT,
            resolution_time TEXT,
            resolution_details TEXT,
            evidence_snapshot TEXT
        )
    """)
    
    conn.commit()
    conn.close()

def save_incident(incident: Dict[str, Any]):
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        INSERT OR REPLACE INTO incidents 
        (id, station_id, anomaly_type, severity, trust, status, detection_time, resolution_time, resolution_details, evidence_snapshot)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        incident["id"],
        incident["stationId"],
        incident["anomalyType"],
        incident["severity"],
        incident["dataTrust"],
        incident["status"],
        incident["detectionTime"],
        incident.get("resolutionTime"),
        incident.get("resolutionDetails"),
        json.dumps(incident.get("evidenceSnapshot", {}))
    ))
    conn.commit()
    conn.close()

def get_all_incidents() -> List[Dict[str, Any]]:
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM incidents ORDER BY detection_time DESC")
    rows = cursor.fetchall()
    conn.close()
    
    incidents = []
    for r in rows:
        item = dict(r)
        item["evidenceSnapshot"] = json.loads(item["evidence_snapshot"]) if item["evidence_snapshot"] else {}
        incidents.append(item)
    return incidents