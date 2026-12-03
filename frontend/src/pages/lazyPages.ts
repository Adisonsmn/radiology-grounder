import { lazy } from 'react'

// Code-split pages: each (with its own libraries, e.g. the zoom viewer) loads only when opened.
// Render them inside <Suspense> (see router.tsx).
export const AboutPage = lazy(() => import('@/pages/AboutPage').then((m) => ({ default: m.AboutPage })))
export const AnalyzePage = lazy(() => import('@/pages/AnalyzePage').then((m) => ({ default: m.AnalyzePage })))
