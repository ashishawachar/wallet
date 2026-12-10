#!/bin/bash
# AI Wallet - one-file launcher for macOS/Linux
# Double-clickable on macOS, or run: ./start.command
cd "$(dirname "$0")" || exit 1

echo "Starting AI Wallet..."

# --- backend: FastAPI on :8000 ---
cd backend || exit 1
if [ ! -f .venv/bin/python ]; then
  echo "Creating Python venv and installing deps (first run only)..."
  python3 -m venv .venv || { echo "python3 not found - install Python 3.10+"; exit 1; }
  .venv/bin/pip install --quiet -r requirements.txt
fi
.venv/bin/uvicorn app.main:app --reload --port 8000 &
BACK=$!
cd ..

# --- frontend: Next.js on :3000 ---
cd frontend || exit 1
if [ ! -d node_modules ]; then
  echo "Installing frontend deps (first run only)..."
  npm install
fi
npx next dev -p 3000 &
FRONT=$!
cd ..

echo ""
echo "  App:      http://localhost:3000"
echo "  API docs: http://localhost:8000/docs"
echo "  Login:    demo@aiwallet.app / demo1234"
echo ""
echo "Waiting for the app to come up..."

for i in $(seq 1 90); do
  curl -sf http://localhost:3000 >/dev/null 2>&1 && { open "http://localhost:3000" 2>/dev/null; break; }
  sleep 2
done

echo "Press Ctrl+C to stop both servers"
trap 'kill $BACK $FRONT 2>/dev/null' INT TERM EXIT
wait
