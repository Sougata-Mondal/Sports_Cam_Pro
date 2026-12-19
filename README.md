# Cricket Cam Pro — Live Broadcast & Scoreboard Studio

Live cricket recording camera, WebRTC broadcast room, custom tournament/team/player builder, and **My Tournaments** stats dashboard.

## Free Database & Deployment Guide

This app supports **PostgreSQL (`DATABASE_URL`)** out-of-the-box with automatic table creation (`cricket_tournaments`, `cricket_app_state`), and automatically falls back to `data/store.json` locally when `DATABASE_URL` is empty.

### Option 1: Free Cloud DB on Neon.tech + Deploy on Render (Recommended)
1. **Create a Free PostgreSQL Database (No credit card)**:
   - Go to [neon.tech](https://neon.tech) (or [supabase.com](https://supabase.com)) and create a free project.
   - Copy the **PostgreSQL Connection String** (`postgresql://...`).
2. **Deploy on Render (Free Web Service)**:
   - Push this project folder to a GitHub repository.
   - Go to [render.com](https://render.com) -> **New +** -> **Web Service** (or **Blueprint** using `render.yaml`).
   - Build Command: `npm install && npm run build`
   - Start Command: `npm start`
   - Add Environment Variable: `DATABASE_URL` = your Neon/Supabase connection string.
3. Once deployed, the top bar badge will show **`Cloud DB`** in green, and all your tournaments, teams, logos, players, and match stats will be saved permanently in PostgreSQL.

### Run Locally
```bash
npm install
npm run build
npm start
```
Open `http://localhost:3000`.
