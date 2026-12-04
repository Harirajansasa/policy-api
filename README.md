# Policy API

Node.js + Express + MongoDB (Mongoose). CSV/XLSX upload is processed in a **worker thread**.

## Setup
```
npm install
cp .env.example .env     # edit MONGO_URI if needed
npm start
```

## Collections
| Collection | Fields |
|---|---|
| agents | agentName |
| users | firstName, dob, address, phone, state, zip, email, gender, userType |
| accounts | accountName, userId |
| lobs | categoryName |
| carriers | companyName |
| policies | policyNumber, policyStartDate, policyEndDate, policyCategoryId (-> lobs), companyCollectionId (-> carriers), userId (-> users), agentId, premiumAmount |

Re-uploading the same file is safe: all writes are upserts (users by firstname+dob+email, policies by policy number).

## APIs
1. **Upload** - `POST /api/upload` (multipart form, field `file`, .csv/.xlsx)
   `curl -F "file=@data-sheet.csv" http://localhost:3000/api/upload`
2. **Search by username** - `GET /api/policies/search?username=Lura`
3. **Aggregate per user** - `GET /api/policies/aggregate` (policy count, total premium, policy list per user)

---

# Task 2

## 1) CPU monitor with auto-restart
`npm start` runs `src/supervisor.js`, which launches `src/server.js` and restarts it whenever it exits.
Inside the server, `src/cpuMonitor.js` samples this process's CPU (main thread + worker threads, as a % of one core) every second.
When it stays at or above **70%** for 3 consecutive samples, the server stops accepting connections and exits with code 75, and the supervisor starts a fresh process. The 3-sample rule stops a single short spike from causing a restart.

Settings (env, all optional): `CPU_THRESHOLD=70`, `CPU_SAMPLE_MS=1000`, `CPU_SUSTAIN_SAMPLES=3`, `RESTART_DELAY_MS=1000`.
Live reading: `GET /api/health/cpu`.
Use `npm run start:server` to run without the supervisor (the monitor then only logs a warning).

## 2) Scheduled message service
`POST /api/messages`
```json
{ "message": "Hello", "day": "Monday", "time": "14:30" }
```
- `day`: a weekday name (next occurrence) or a date `YYYY-MM-DD`
- `time`: 24-hour `HH:mm`, in the server's local time zone

Returns `201` with `willBeInsertedAt`. The request is stored in the `scheduledmessages` collection; a scheduler (polls every 5s, `SCHEDULER_POLL_MS`) inserts it into the `messages` collection once the time arrives.
Because schedules live in MongoDB, they survive a CPU-triggered restart, and anything that came due while the server was down is inserted on startup.

- `GET /api/messages` - messages already inserted
- `GET /api/messages/scheduled` - all schedules and their status
