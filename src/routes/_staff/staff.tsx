import { createFileRoute, useRouter } from '@tanstack/react-router'
import {
  addStaffMember,
  listStaff,
  removeStaffMember,
} from '../../server/functions/staff.ts'
import { StaffPage } from '../../ui/staff.tsx'

export const Route = createFileRoute('/_staff/staff')({
  loader: () => listStaff(),
  component: Staff,
})

function Staff() {
  const members = Route.useLoaderData()
  const { staff } = Route.useRouteContext()
  const router = useRouter()
  return (
    <StaffPage
      members={members}
      you={staff.userId}
      onAdd={async (email) => {
        const result = await addStaffMember({ data: { email } })
        await router.invalidate()
        return result
      }}
      onRemove={async (userId) => {
        const result = await removeStaffMember({ data: { userId } })
        await router.invalidate()
        return result
      }}
    />
  )
}
