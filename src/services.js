// =====================================================
// SKYGUARD AI - TELEMETRY & SERVICE ADAPTER LAYER
// WebSocket Streaming + Physical Limits Validation
// =====================================================

export const DATA_SOURCE_MODES = {
  DEMO: "DEMO_SIMULATION",
  FASTAPI: "FASTAPI_BACKEND",
  WEBSOCKET: "WEBSOCKET_STREAM",
};

const configuredApiBase = import.meta.env.VITE_API_BASE_URL;
const httpBase = configuredApiBase
  ? new URL(configuredApiBase.includes("://") ? configuredApiBase : `https://${configuredApiBase}`).origin
  : "http://localhost:8000";

export const API_CONFIG = {
  httpBase,
  wsBase: httpBase.replace(/^http/, "ws"),
  endpoints: {
    health: "/health",
    analyse: "/analyse",
    stations: "/stations",
    incidents: "/incidents",
    scenario: "/scenario",
    wsTelemetry: "/ws/telemetry",
  },
  timeoutMs: 4000,
};

export const ALERT_PRIORITIES = {
  CRITICAL: { level: 5, color: "#ef4444", label: "CRITICAL ALERT", badgeClass: "severity-high" },
  HIGH: { level: 4, color: "#f97316", label: "HIGH WARNING", badgeClass: "severity-high" },
  MEDIUM: { level: 3, color: "#eab308", label: "OPERATIONAL ADVISORY", badgeClass: "severity-medium" },
  LOW: { level: 2, color: "#3b82f6", label: "ROUTINE NOTICE", badgeClass: "severity-low" },
  INFO: { level: 1, color: "#10b981", label: "SYSTEM INFO", badgeClass: "severity-low" },
};

// Physical validation limits (WMO Standard Guidelines)
export const PHYSICAL_LIMITS = {
  temperature: { min: -60.0, max: 60.0, maxRateOfChange: 8.0 },
  humidity: { min: 0.0, max: 100.0, maxRateOfChange: 25.0 },
  windSpeed: { min: 0.0, max: 120.0, maxRateOfChange: 35.0 },
  pressure: { min: 870.0, max: 1085.0, maxRateOfChange: 6.0 },
};

export function validatePhysicalBounds(reading, prevReading = null) {
  const flags = [];
  let isPhysicallyValid = true;

  if (reading.temperature < PHYSICAL_LIMITS.temperature.min || reading.temperature > PHYSICAL_LIMITS.temperature.max) {
    flags.push(`Physical limit violation: Temperature ${reading.temperature}°C out of range [-60, 60]`);
    isPhysicallyValid = false;
  }

  if (reading.humidity < PHYSICAL_LIMITS.humidity.min || reading.humidity > PHYSICAL_LIMITS.humidity.max) {
    flags.push(`Physical limit violation: Humidity ${reading.humidity}% out of range [0, 100]`);
    isPhysicallyValid = false;
  }

  if (prevReading && Math.abs(reading.temperature - prevReading.temperature) > PHYSICAL_LIMITS.temperature.maxRateOfChange) {
    flags.push(`Unrealistic rate of change: ΔT ${Math.abs(reading.temperature - prevReading.temperature).toFixed(1)}°C exceeds limit`);
  }

  return { isPhysicallyValid, flags };
}

export function calculateHaversineDistance(coord1, coord2) {
  const R = 6371;
  const dLat = ((coord2.lat - coord1.lat) * Math.PI) / 180;
  const dLon = ((coord2.lon - coord1.lon) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((coord1.lat * Math.PI) / 180) *
      Math.cos((coord2.lat * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function calculateRegionalConsensus(targetStationId, allStations, targetParam = "temperature") {
  const target = allStations[targetStationId];
  if (!target) return { consensusValue: 28.5, nearestStationId: null, distanceKm: 0 };

  let totalWeight = 0;
  let weightedSum = 0;
  let minDistance = Infinity;
  let nearestStationId = null;

  Object.values(allStations).forEach((station) => {
    if (station.id === targetStationId) return;

    const dist = Math.max(0.5, calculateHaversineDistance(target.coordinates, station.coordinates));
    if (dist < minDistance) {
      minDistance = dist;
      nearestStationId = station.id;
    }

    const weight = 1 / dist;
    const currentVal = station.currentReading ? station.currentReading[targetParam] : station.nearbyTemperature;
    weightedSum += currentVal * weight;
    totalWeight += weight;
  });

  const consensusValue = totalWeight > 0 ? Number((weightedSum / totalWeight).toFixed(2)) : target.referenceTemperature;
  return {
    consensusValue,
    nearestStationId,
    distanceKm: Number(minDistance.toFixed(1)),
  };
}

/**
 * WebSocket Real-Time Telemetry Stream Manager
 */
export function createTelemetryStream(stationId, onPacket, onError) {
  let ws = null;
  let isClosedManually = false;

  const connect = () => {
    ws = new WebSocket(`${API_CONFIG.wsBase}${API_CONFIG.endpoints.wsTelemetry}/${stationId}`);

    ws.onopen = () => {
      console.log(`[SkyGuard WS] Connected to live stream for ${stationId}`);
    };

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type !== "pong") {
          onPacket(payload);
        }
      } catch (e) {
        console.error("[SkyGuard WS] JSON parse error:", e);
      }
    };

    ws.onerror = (err) => {
      if (onError) onError(err);
    };

    ws.onclose = () => {
      if (!isClosedManually) {
        console.log(`[SkyGuard WS] Disconnected. Reconnecting in 3 seconds...`);
        setTimeout(connect, 3000);
      }
    };
  };

  connect();

  return {
    close: () => {
      isClosedManually = true;
      if (ws) ws.close();
    },
    sendHeartbeat: () => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send("ping");
      }
    },
  };
}

export async function fetchStationReading(stationId, mode = DATA_SOURCE_MODES.DEMO, mockPayload = null) {
  const startTime = performance.now();

  if (mode === DATA_SOURCE_MODES.FASTAPI) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), API_CONFIG.timeoutMs);

      const response = await fetch(`${API_CONFIG.httpBase}${API_CONFIG.endpoints.analyse}/${stationId}`, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) throw new Error(`HTTP Error ${response.status}`);
      const data = await response.json();
      return {
        data,
        source: DATA_SOURCE_MODES.FASTAPI,
        latencyMs: Math.round(performance.now() - startTime),
        connected: true,
      };
    } catch (err) {
      return {
        data: mockPayload,
        source: DATA_SOURCE_MODES.DEMO,
        latencyMs: Math.round(performance.now() - startTime),
        connected: false,
        fallbackReason: err.message,
      };
    }
  }

  return Promise.resolve({
    data: mockPayload,
    source: DATA_SOURCE_MODES.DEMO,
    latencyMs: 12,
    connected: true,
  });
}