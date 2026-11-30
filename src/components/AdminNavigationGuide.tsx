'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import { getAdminNavigation } from '@/lib/admin-navigation'
import { isJobId } from '@/utils/caption-jobs'

export default function AdminNavigationGuide({
  preview = false,
}: {
  preview?: boolean
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const context = getAdminNavigation(preview ? '/overview' : pathname)
  if (!context || context.page.id === 'overview') return null
  const { breadcrumbs, isDetail } = context
  const jobId = searchParams.get('jobId')
  const showJobReturn =
    !preview &&
    isDetail &&
    context.group.id === 'caption-generation' &&
    jobId &&
    isJobId(jobId)
  return (
    <div
      className="mb-5 space-y-3"
      style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
          {breadcrumbs.map((crumb, index) => (
            <li
              key={`${index}-${crumb.label}`}
              className="flex min-w-0 items-center gap-2"
            >
              {index > 0 && (
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
              )}
              {crumb.href ? (
                <Link
                  href={preview ? '/admin-preview' : crumb.href}
                  className="rounded-sm text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span
                  className="break-all"
                  aria-current={
                    index === breadcrumbs.length - 1 ? 'page' : undefined
                  }
                >
                  {crumb.label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      {showJobReturn && (
        <Link
          href={`/caption-job/${jobId}`}
          className="inline-flex rounded-md text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Return to Caption Job {jobId}
        </Link>
      )}
    </div>
  )
}
