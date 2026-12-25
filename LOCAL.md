# Run Project93 on your machine

You do **not** need to copy hidden values out of the Vercel dashboard.

## 1. Create `.env.local` in the project root

```env
SESSION_SECRET=paste-output-from-step-below
GROQ_API_KEY=gsk_...
```

### `SESSION_SECRET` (new value is fine)

Local can use a **different** secret than production. It only signs cookies on your laptop.

**macOS / Linux / Git Bash:**

```bash
openssl rand -hex 32
```

**Windows PowerShell:**

```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
```

Paste the result into `.env.local` as `SESSION_SECRET=...`.

### `GROQ_API_KEY`

Vercel hides saved env values, so you usually **cannot copy** them from the website.

1. Open [Groq Console → API Keys](https://console.groq.com/keys).
2. Create a key (or reveal one you saved when you first added it to Vercel).
3. Put it in `.env.local` as `GROQ_API_KEY=gsk_...`.

Optional: if you use Vercel CLI and are logged in, pull env into a file (secrets stay on disk only):

```bash
npx vercel env pull .env.local
```

Run that in the project folder after `npx vercel link`.

## 2. Start the app

```bash
npm install
npm run dev:api
```

Open **http://localhost:3000** (not 5173).

- `dev:api` = Vite on **3000** + local `/api` server (no `vercel login`).
- `dev:vercel` = real Vercel runtime (needs `vercel login` + `vercel link`).

## 3. Connect Swiggy

Click **Connect Swiggy** → phone OTP.

If redirect fails locally, ask Builders Club to allow:

`http://localhost:3000/api/swiggy/auth/callback`

## Troubleshooting

| Symptom | Fix |
|--------|-----|
| `ERR_EMPTY_RESPONSE` on :3000 | Stop other servers; run `npm run dev:api` and wait for `VITE ... ready`. |
| Page loads but Groq errors | Set `GROQ_API_KEY` in `.env.local`; restart `dev:api`. |
| Swiggy always `nagpur-directory` | Connect Swiggy; check `/api/swiggy/auth/status` in DevTools → Network. |
| `vercel dev` hangs on login | Use `npm run dev:api` instead. |