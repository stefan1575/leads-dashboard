import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/_staff/')({
  beforeLoad: () => {
    redirect({ to: '/deliveries', throw: true })
  },
})
