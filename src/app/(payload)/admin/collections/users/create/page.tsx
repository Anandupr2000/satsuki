import { redirect } from 'next/navigation'

// B07: Users → Create New opens the invite popup on the Users list. This is navigation only; the real restriction is
// server-side (Users access.create is false and the beforeChange hook refuses non-service creates).
// Payload's first-user screen lives at /admin/create-first-user and is not affected.
export default function Page() {
  redirect('/admin/collections/users?invite=1')
}
