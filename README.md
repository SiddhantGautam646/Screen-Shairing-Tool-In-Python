# Screen Shair Tool — React + Python + Chrome Extension (tabCapture)

- Viewer me loader overlay, Sharer me Accept ke baad chooser nahi (extension on).
- Extension sirf `localhost:3000` tab capture karta hai; fallback chooser available if extension absent.

## Run backend
cd backend
python -m venv .venv
# activate venv (Windows/macOS/Linux)
pip install fastapi uvicorn websockets
uvicorn main:app --host 0.0.0.0 --port 8888

## Run frontend
cd frontend
npm install
npm start

## Load Chrome Extension
chrome://extensions -> Developer Mode -> Load unpacked -> select chrome-extension/
