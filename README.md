# SEN AI Business Manager

A mobile-first business management workspace built with Next.js, TypeScript and Tailwind CSS.

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Current status

- Responsive dashboard foundation for desktop and mobile.
- Navigation shell and business workspace overview.
- Assistant interface is currently a UI shell; it does not call an AI provider yet.
- Business metrics and activity are intentionally empty until real business data is connected.
- No secrets or API keys belong in this repository.

## Next engineering steps

1. Add secure Supabase authentication and tenant-scoped business data.
2. Implement business profile and verified knowledge storage.
3. Connect the AI assistant through server-side API routes with usage limits.
4. Add inbox and customer workflows with owner-controlled sending.
5. Add automated checks and deploy a preview before production.
