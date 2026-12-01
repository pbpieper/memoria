/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  /** Set by Vercel at build time: 'production' or 'preview'. Missing in local runs. */
  readonly VITE_VERCEL_ENV?: string
  readonly VITE_VERCEL_GIT_COMMIT_SHA?: string
  /** '1' turns on the local Creative Hub (localhost:8420) outside `npm run dev`. */
  readonly VITE_CREATIVE_HUB?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
