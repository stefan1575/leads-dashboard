import { createFileRoute } from '@tanstack/react-router'

import { appName } from '#/app-name'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold">{appName}</h1>
    </div>
  )
}
