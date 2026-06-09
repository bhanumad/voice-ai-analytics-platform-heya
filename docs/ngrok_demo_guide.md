# Ngrok Demo Guide — Heya AI

Use this guide to expose the Heya backend publicly so teammates can access the dashboard from their own devices during a demo.

---

## What You Need

- Ngrok installed (Microsoft Store): https://apps.microsoft.com/detail/ngrok/9P8D0L6BWNT8
- A free ngrok account: https://ngrok.com/signup
- Your authtoken from: https://dashboard.ngrok.com/get-started/your-authtoken

---

## One-Time Setup (do this once)

**1. Add your authtoken**
```powershell
ngrok config add-authtoken YOUR_TOKEN_HERE
```

**2. Enable Vite to accept external connections**

Already done in `vite.config.js` — no action needed.

**3. Update `apiClient.js` to use the ngrok URL**

In `frontend/src/api/apiClient.js`, change:
```js
baseURL: 'http://localhost:8000',
```
to your ngrok URL (see Step 2 in Every Demo section below).

---

## Every Demo — Step by Step

**Step 1 — Start everything on your laptop**
```powershell
# Terminal 1 — Backend
$env:PYTHONIOENCODING = "utf-8"
conda activate heya_v2
cd D:/rmit/semester_4/project/backend
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2 — Frontend
cd D:/rmit/semester_4/project/frontend
npm run dev

# Terminal 3 — Ollama (if not already running)
C:\Users\Bhanu\AppData\Local\Programs\Ollama\ollama.exe serve
```

**Step 2 — Start ngrok tunnel**
```powershell
# Terminal 4
ngrok http 8000
```

Copy the **Forwarding URL** — looks like:
```
https://xxxx-xxxx-xxxx.ngrok-free.app
```

**Step 3 — Update the frontend to use ngrok**

In `frontend/src/api/apiClient.js`:
```js
baseURL: 'https://xxxx-xxxx-xxxx.ngrok-free.app',
```
Then save the file — Vite hot-reloads automatically.

**Step 4 — Find your local IP**
```powershell
Get-NetIPAddress -AddressFamily IPv4 | Select-Object IPAddress, InterfaceAlias
```
Look for the **Wi-Fi** row — e.g. `10.90.45.218`

> **Note:** Your WiFi IP changes every time you reconnect to the network (DHCP). Always run this command fresh each demo session — do not assume it's the same as last time.

**Step 5 — Share with teammates**

Everyone on the same WiFi opens:
```
http://YOUR_WIFI_IP:5173
```
Example: `http://10.90.45.218:5173`

---

## After the Demo — Revert

Change `apiClient.js` back to localhost:
```js
baseURL: 'http://localhost:8000',
```

---

## Demo Accounts

| Email | Password | Role |
|---|---|---|
| admin@heya.au | heya_admin_2026 | Heya Admin |
| admin@artel.com | artel_2026 | Artel Apartments |
| admin@mvaallegal.com | mvaa_2026 | MVAA Legal |

---

## Rules for Teammates During Demo

- **Dashboard, login, filters** — use freely, all at once is fine
- **RAG / Ask Your Data** — one person at a time, max 5 questions per minute
- **Agent Analysis** — same as RAG, take turns

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `ERR_NGROK_334` — endpoint already online | You have two ngrok sessions open. Close one. Free plan = 1 tunnel only. |
| ngrok not recognized in terminal | Go to Windows Settings → Apps → Advanced app settings → App execution aliases → enable ngrok |
| Dashboard loads but API calls fail | Check `apiClient.js` has the correct ngrok URL, not localhost |
| Teammates can't reach `10.90.x.x:5173` | Make sure everyone is on the same WiFi network as your laptop |
| Blank page after login | Restart frontend (`npm run dev`) after editing `apiClient.js` |
