import { Outlet } from 'react-router'
import { SectionLayout } from '@/components/layout/section-layout'
import { CONSOLE_GROUPS } from './sections'

/** The admin console: its sections, then the one that's open. */
export function ConsoleLayout() {
  return (
    <SectionLayout name="Admin console" root="/admin" groups={CONSOLE_GROUPS}>
      {/* Lists lay their rows out by how much room this column has. */}
      <div className="@container">
        <Outlet />
      </div>
    </SectionLayout>
  )
}
