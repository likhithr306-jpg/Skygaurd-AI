# SkyGuard AI

SkyGuard AI is a React dashboard backed by a FastAPI telemetry and anomaly-detection service.

## Run locally

From the project directory, start the backend in one terminal:

```powershell
python -m pip install -r backend\requirements.txt
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

In a second terminal, start the frontend:

```powershell
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`). The backend API documentation is at `http://localhost:8000/docs`.

In PowerShell installations where `npm` is blocked by script execution policy, use `npm.cmd` in place of `npm`.

## Deploy on Render

The root `render.yaml` defines a public static frontend and a FastAPI backend. In Render, choose **New → Blueprint**, connect this GitHub repository, and apply the blueprint. Once both services are deployed, share the frontend service's `onrender.com` URL.

The frontend reads the backend host from `VITE_API_BASE_URL`; the blueprint connects it to the API service automatically. The free backend may sleep while idle, so its first request can take a little longer. The SQLite database is local to the service and is not durable across redeploys or instance replacement.
