import { createBrowserRouter } from 'react-router'
import { AppLayout, ContainedLayout, type RouteHandle } from '@/components/layout/AppLayout'
import { AboutPage } from '@/pages/AboutPage'
import { AnalyzePage } from '@/pages/AnalyzePage'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'

const withFooter: RouteHandle = { footer: true }

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <HomePage />, handle: withFooter },
      { path: '/about', element: <AboutPage />, handle: withFooter },
      {
        element: <ContainedLayout />,
        children: [
          { path: '/analyze', element: <AnalyzePage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])
