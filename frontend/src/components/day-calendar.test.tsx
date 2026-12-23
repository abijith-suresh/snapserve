import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DayCalendar } from './day-calendar'

const ZONE = 'Asia/Kolkata'

const day = (date: string, times = 2) => ({
  date,
  starts: Array.from({ length: times }, (_, index) => `${date}T0${index + 3}:30:00Z`),
})

/** 24 December is a Thursday; 2027 starts on a Friday. */
const DAYS = [
  day('2026-12-24', 8),
  day('2026-12-26'),
  day('2026-12-31'),
  day('2027-01-01', 1),
  day('2027-01-20'),
]

const picked = vi.fn()

/** The calendar as its callers use it: the first free day chosen until another is. */
function Calendar({ days = DAYS, timeZone = ZONE }) {
  const [date, setDate] = useState<string | null>(null)
  const selected = days.find((item) => item.date === date)?.date ?? days[0]?.date
  return (
    <DayCalendar
      days={days}
      selected={selected}
      timeZone={timeZone}
      onSelect={(next) => {
        picked(next)
        setDate(next)
      }}
    />
  )
}

const month = () => screen.getByRole('grid').getAttribute('aria-labelledby') as string
const title = () => document.getElementById(month())
/** A day of the month on screen, by the start of its name: "Thursday, 24 December". */
const dayButton = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}, `) })
const button = (name: string) => screen.getByRole('button', { name })
const chosenCells = () => screen.getByRole('grid').querySelectorAll('td[aria-selected="true"]')

/** The one day Tab reaches. */
function tabStop(): string | null | undefined {
  const stops = screen.getByRole('grid').querySelectorAll('[data-date][tabindex="0"]')
  expect(stops).toHaveLength(1)
  return stops[0]?.getAttribute('data-date')
}

beforeEach(() => {
  picked.mockClear()
  // Only the date is faked: user events keep their real timers.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-23T06:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('the day calendar', () => {
  it('opens on the first free day, in a week that starts on Monday', () => {
    render(<Calendar />)

    expect(title()).toHaveTextContent('December 2026')
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Mo',
      'Tu',
      'We',
      'Th',
      'Fr',
      'Sa',
      'Su',
    ])
    // 1 December 2026 is a Tuesday, so it sits in the second column.
    const [, firstWeek] = screen.getAllByRole('row')
    const cells = (firstWeek as HTMLElement).querySelectorAll('td')
    expect(cells[0]).toBeEmptyDOMElement()
    expect(cells[1]).toHaveTextContent('1')

    const first = dayButton('Thursday, 24 December 2026')
    expect(first).toHaveAccessibleName(/, 8 free times$/)
    expect(first.closest('td')).toHaveAttribute('aria-selected', 'true')
    expect(chosenCells()).toHaveLength(1)
    expect(tabStop()).toBe('2026-12-24')
  })

  it('has six rows of days whatever the month needs, so its height never changes', async () => {
    const user = userEvent.setup()
    // August 2027 starts on a Sunday and needs all six; December 2026 needs five.
    render(<Calendar days={[day('2026-12-24'), day('2027-08-31')]} />)
    expect(screen.getAllByRole('row')).toHaveLength(7)
    await user.click(button('Next month'))
    expect(screen.getAllByRole('row')).toHaveLength(7)
    expect(dayButton('Tuesday, 31 August 2027')).toBeInTheDocument()
  })

  it('picks free days only, and says how many times each has', async () => {
    const user = userEvent.setup()
    render(<Calendar />)

    const full = dayButton('Friday, 25 December 2026')
    expect(full).toHaveAccessibleName(/, no free times$/)
    expect(full).toHaveAttribute('aria-disabled', 'true')
    await user.click(full)
    expect(picked).not.toHaveBeenCalled()

    await user.click(dayButton('Saturday, 26 December 2026'))
    expect(picked).toHaveBeenCalledExactlyOnceWith('2026-12-26')
    expect(dayButton('Saturday, 26 December 2026').closest('td')).toHaveAttribute(
      'aria-selected',
      'true'
    )
    // Pressing the chosen day again changes nothing: its chosen time would be lost.
    await user.click(dayButton('Saturday, 26 December 2026'))
    expect(picked).toHaveBeenCalledTimes(1)
  })

  it('turns between the months that have free days, into the new year', async () => {
    const user = userEvent.setup()
    render(<Calendar />)

    const previous = button('Previous month')
    const next = button('Next month')
    expect(previous).toHaveAttribute('aria-disabled', 'true')
    await user.click(previous)
    expect(title()).toHaveTextContent('December 2026')

    await user.click(next)
    expect(title()).toHaveTextContent('January 2027')
    expect(dayButton('Friday, 1 January 2027')).toHaveAccessibleName(/, 1 free time$/)
    // Turning the page chooses nothing, and leaves focus on the arrow, even at the last month.
    expect(picked).not.toHaveBeenCalled()
    expect(next).toHaveAttribute('aria-disabled', 'true')
    expect(next).toHaveFocus()
    expect(tabStop()).toBe('2027-01-01')

    await user.click(previous)
    expect(title()).toHaveTextContent('December 2026')
    expect(tabStop()).toBe('2026-12-24')
  })

  it('skips a month with nothing free', async () => {
    const user = userEvent.setup()
    render(<Calendar days={[day('2027-01-31'), day('2027-03-02')]} />)

    await user.click(button('Next month'))
    expect(title()).toHaveTextContent('March 2027')

    await user.click(button('Previous month'))
    dayButton('Sunday, 31 January 2027').focus()
    await user.keyboard('{ArrowRight}')
    expect(dayButton('Monday, 1 March 2027')).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(dayButton('Sunday, 31 January 2027')).toHaveFocus()
  })

  it('shows today’s month with nothing to pick when there are no free days', async () => {
    const user = userEvent.setup()
    render(<Calendar days={[]} />)

    expect(title()).toHaveTextContent('December 2026')
    expect(button('Previous month')).toHaveAttribute('aria-disabled', 'true')
    expect(button('Next month')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByRole('button', { name: /, \d+ free times?$/ })).toBeNull()
    expect(chosenCells()).toHaveLength(0)
    expect(tabStop()).toBe('2026-12-23')

    dayButton('Wednesday, 23 December 2026').focus()
    await user.keyboard('{ArrowRight}{Enter}')
    expect(dayButton('Thursday, 24 December 2026')).toHaveFocus()
    expect(picked).not.toHaveBeenCalled()
  })

  it('moves by day, week, week end and month with the keyboard, then picks', async () => {
    const user = userEvent.setup()
    render(<Calendar />)

    await user.tab()
    await user.tab()
    await user.tab()
    expect(dayButton('Thursday, 24 December 2026')).toHaveFocus()

    const press = async (key: string, name: string) => {
      await user.keyboard(key)
      expect(dayButton(name)).toHaveFocus()
    }
    await press('{ArrowRight}', 'Friday, 25 December 2026')
    await press('{ArrowLeft}', 'Thursday, 24 December 2026')
    await press('{ArrowUp}', 'Thursday, 17 December 2026')
    await press('{ArrowDown}', 'Thursday, 24 December 2026')
    await press('{Home}', 'Monday, 21 December 2026')
    await press('{End}', 'Sunday, 27 December 2026')
    // Nothing earlier has free days, so it stays.
    await press('{PageUp}', 'Sunday, 27 December 2026')
    await press('{PageDown}', 'Wednesday, 27 January 2027')
    expect(title()).toHaveTextContent('January 2027')
    await press('{ArrowDown}', 'Wednesday, 27 January 2027')
    await press('{PageUp}', 'Sunday, 27 December 2026')
    // Into the next month a day at a time.
    await press('{End}', 'Sunday, 27 December 2026')
    await press('{ArrowDown}', 'Sunday, 3 January 2027')
    expect(tabStop()).toBe('2027-01-03')
    expect(picked).not.toHaveBeenCalled()

    await press('{ArrowUp}', 'Sunday, 27 December 2026')
    await press('{ArrowLeft}', 'Saturday, 26 December 2026')
    await user.keyboard('{Enter}')
    expect(picked).toHaveBeenLastCalledWith('2026-12-26')
    expect(dayButton('Saturday, 26 December 2026')).toHaveFocus()
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    await user.keyboard(' ')
    expect(picked).toHaveBeenLastCalledWith('2026-12-24')
  })

  it('stops the week end where the month beyond has nothing free', async () => {
    const user = userEvent.setup()
    // 1 December 2026 is a Tuesday: its week starts in November.
    render(<Calendar days={[day('2026-12-01')]} />)

    dayButton('Tuesday, 1 December 2026').focus()
    await user.keyboard('{Home}')
    expect(dayButton('Tuesday, 1 December 2026')).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(dayButton('Tuesday, 1 December 2026')).toHaveFocus()
  })

  it('goes by the pro’s time zone, not the browser’s', () => {
    // New Year's Eve in Los Angeles, already New Year's Day in India.
    vi.stubEnv('TZ', 'America/Los_Angeles')
    vi.setSystemTime(new Date('2026-12-31T20:00:00Z'))
    expect(new Date().getDate()).toBe(31)
    render(<Calendar days={[day('2027-01-02')]} />)

    const today = dayButton('Friday, 1 January 2027')
    expect(today).toHaveAttribute('aria-current', 'date')
    expect(screen.getByRole('grid').querySelectorAll('[aria-current="date"]')).toHaveLength(1)
    // The dates stay where the API put them: 2 January is a Saturday, the sixth column.
    const cell = dayButton('Saturday, 2 January 2027').closest('td') as HTMLTableCellElement
    expect(cell.cellIndex).toBe(5)
    expect(cell).toHaveAttribute('aria-selected', 'true')
  })
})
