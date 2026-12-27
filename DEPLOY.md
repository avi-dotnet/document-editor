# Free hosting notes (not deployed yet)

This app is a Python web service, so it needs a host that runs Python —
static-only hosts (GitHub Pages, Cloudflare Pages) cannot run the backend.
Nothing has been deployed and no account has been created; these are notes
for when Abhishek decides.

## Start command (all platforms)

```bash
pip install -r requirements.txt
python run.py          # reads the PORT environment variable
```

## Options and caveats

- **Render (free web service)** — easiest: connect the GitHub repo, choose
  Python, build `pip install -r requirements.txt`, start `python run.py`.
  Caveats: free services sleep after inactivity (first load can take about a
  minute) and the disk is ephemeral, so saved projects in `data/projects/`
  are lost on restart/redeploy.
- **Railway** — simple deploys from GitHub with usage-based pricing. The old
  always-free tier is gone; new accounts get trial credit, then a paid plan
  is needed. Check current pricing before choosing it.
- **Fly.io** — runs the app in small machines close to users and needs a
  `Dockerfile` or `fly launch`. Free allowances have changed over time and a
  payment method is usually required for verification, even for small usage.
- **PythonAnywhere (free)** — truly free Python hosting, but the free tier
  has CPU limits, one web app, and outbound restrictions; FastAPI needs an
  ASGI setup, which is less straightforward there than on Render.
- **Hugging Face Spaces (free, Docker SDK)** — can run a FastAPI app in a
  Docker Space on free CPU hardware. Good for a demo; storage is ephemeral
  unless a dataset repo is used.

## Before any public deployment

1. Add authentication — saved projects are currently visible to anyone who
   can reach the API.
2. Move project storage to a durable free database (for example Supabase or
   Neon Postgres free tiers) if saved projects must survive restarts.
3. Keep the 20 MB / 30-page PDF limits, or lower them for free-tier memory.
4. Set `PORT` from the platform (already supported in `run.py`) and do not
   enable `RELOAD` in production.
