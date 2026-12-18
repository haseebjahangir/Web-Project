# Putting FoodLoop online

FoodLoop runs as **one web service** (the API also serves the built React app) plus
**one PostgreSQL database**. `render.yaml` in the project root describes both, so
Render can set everything up from the GitHub repository.

## What you need

- The GitHub repository (already there: `haseebjahangir/Web-Project`).
- A free account on [render.com](https://render.com), made by one team member.
  Sign up with GitHub so Render can read the repository.

## Steps (about 10 minutes)

1. Merge the work into `main` (or pick the branch you want to show in step 3).
2. In Render: **New → Blueprint**, choose the `Web-Project` repository.
3. Render reads `render.yaml` and shows a database (`foodloop-db`) and a web service
   (`foodloop`). It asks for one value:
   - `WEB_ORIGIN`: the address Render gives the service, for example
     `https://foodloop.onrender.com`. You can leave it empty first and fill it in
     under **Environment** once the address is shown, then redeploy.
4. Click **Apply**. The first build takes 3–5 minutes. Render runs the database
   migrations on every start (`npm start` → `prisma migrate deploy`).
5. Add the demo data once: in the service, open **Shell** and run
   `npm run db:seed -w apps/api`. All seed accounts use the password `foodloop123`.
6. Open the address on a laptop and on two phones. Check:
   - the home page map shows pins, and the ticker moves;
   - **Demo → Play Live Night** moves things on every screen at once;
   - on a phone: install it (browser menu → *Add to Home screen*), scan a pickup QR
     code with the camera, and press *Use my location* on Browse;
   - `/status` shows the database as up.

## Good to know

- **Free plans sleep.** A free Render service stops after 15 minutes without visits
  and takes ~1 minute to wake. Open the site a few minutes before presenting.
- **Free databases expire** after 30 days on Render's free plan; re-create it with
  the blueprint if needed, then seed again.
- **Uploaded photos** are stored on the service's disk and disappear when it
  restarts. Seeded photos come back with the seed.
- **Phone alerts (push)** need `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and
  `VAPID_SUBJECT` in **Environment**. Copy them from your local `apps/api/.env`
  (`npm run setup` creates them).
- Turn the Demo panel off for a real launch: set `DEMO_MODE` to `false`.

## Testing on phones before it is online

On the laptop, with phones on the same Wi-Fi:

```
npm run dev:phone
```

Open the `Network:` address Vite prints (it starts with `https://192.168.…:5173`)
on the phone. The certificate is made on the spot, so the phone warns once:
choose *Advanced → Proceed*. HTTPS is what lets the camera and location work.
If Windows asks whether Node.js may use the network, allow it on **private** networks.
