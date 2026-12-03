import { createBrowserRouter } from 'react-router'
import { Layout } from '@/components/Layout'
import { AboutPage } from '@/pages/AboutPage'
import { AnalyzePage } from '@/pages/AnalyzePage'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/analyze', element: <AnalyzePage /> },
      { path: '/about', element: <AboutPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
