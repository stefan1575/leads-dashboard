import { Link, createFileRoute } from '@tanstack/react-router'
import { listUnassigned } from '../../server/functions/clients.ts'
import { pageOf, pageSearch } from '../../ui/messages.tsx'
import { UnassignedPage } from '../../ui/unassigned.tsx'

export const Route = createFileRoute('/_staff/unassigned')({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => ({ page: pageOf(search) }),
  loader: ({ deps }) => listUnassigned({ data: { page: deps.page } }),
  component: Unassigned,
})

function Unassigned() {
  return (
    <UnassignedPage
      page={Route.useLoaderData()}
      linkTo={(number, label) => (
        <Link
          to="/unassigned"
          search={number > 1 ? { page: number } : {}}
          className="underline"
        >
          {label}
        </Link>
      )}
    />
  )
}
