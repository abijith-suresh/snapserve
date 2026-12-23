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

/** Today is Wednesday 23 December 2026, and the window runs to Friday 22 January. */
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

const title = () =>
  document.getElementById(screen.getByRole('grid').getAttribute('aria-labelledby') as string)
/** A day, by the start of its name: "Thursday, 24 December 2026". */
const dayButton = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}, `) })
const chosenCells = () => screen.getByRole('grid').querySelectorAll('td[aria-selected="true"]')

/** Each week's cells: what a day reads, or '' where the grid has no day. */
const weeks = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent))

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
  it('shows every bookable day at once, from this week, Monday first', () => {
    render(<Calendar />)

    expect(title()).toHaveTextContent('December 2026 to January 2027')
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Mo',
      'Tu',
      'We',
      'Th',
      'Fr',
      'Sa',
      'Su',
    ])
    // Nothing before today or after the 30 days, and the new month is named on its 1st.
    expect(weeks()).toEqual([
      ['', '', '23', '24', '25', '26', '27'],
      ['28', '29', '30', '31', '1 Jan', '2', '3'],
      ['4', '5', '6', '7', '8', '9', '10'],
      ['11', '12', '13', '14', '15', '16', '17'],
      ['18', '19', '20', '21', '22', '', ''],
    ])
    expect(screen.queryByRole('button', { name: /month/i })).toBeNull()

    const first = dayButton('Thursday, 24 December 2026')
    expect(first).toHaveAccessibleName(/, 8 free times$/)
    expect(first.closest('td')).toHaveAttribute('aria-selected', 'true')
    expect(chosenCells()).toHaveLength(1)
    expect(tabStop()).toBe('2026-12-24')
  })

  it('draws a stepped rule where the month changes', () => {
    render(<Calendar />)
    const cell = (name: string) => dayButton(name).closest('td')

    expect(cell('Friday, 1 January 2027')).toHaveClass('border-t', 'border-l')
    expect(cell('Saturday, 2 January 2027')).toHaveClass('border-t')
    expect(cell('Saturday, 2 January 2027')).not.toHaveClass('border-l')
    expect(cell('Thursday, 7 January 2027')).toHaveClass('border-t')
    expect(cell('Friday, 8 January 2027')).not.toHaveClass('border-t')
    expect(cell('Thursday, 31 December 2026')).not.toHaveClass('border-t')
  })

  it.each([
    // Today, the range, the weeks it takes, and the first and last days.
    ['2027-02-01', 'February to March 2027', 5, 'Monday, 1 February', 'Wednesday, 3 March'],
    [
      '2026-12-27',
      'December 2026 to January 2027',
      6,
      'Sunday, 27 December',
      'Tuesday, 26 January',
    ],
    ['2027-03-01', 'March 2027', 5, 'Monday, 1 March', 'Wednesday, 31 March'],
  ])('has the same rows for a month from %s, whatever is free', (today, range, rows, from, to) => {
    vi.setSystemTime(new Date(`${today}T06:00:00Z`))
    render(<Calendar days={[day(today)]} />)

    expect(title()).toHaveTextContent(range)
    expect(weeks()).toHaveLength(rows)
    const days = screen.getByRole('grid').querySelectorAll('[data-date]')
    expect(days).toHaveLength(31)
    expect(days[0]).toHaveAccessibleName(new RegExp(`^${from} `))
    expect(days[30]).toHaveAccessibleName(new RegExp(`^${to} `))
  })

  it('never leaves out a free day, even one past the window it expects', () => {
    // A page left open past midnight, or a browser clock a day behind.
    render(<Calendar days={[day('2026-12-24'), day('2027-01-25')]} />)

    expect(dayButton('Monday, 25 January 2027')).toHaveAccessibleName(/, 2 free times$/)
    expect(weeks()).toHaveLength(6)
  })

  it('picks free days only, and says how many times each has', async () => {
    const user = userEvent.setup()
    render(<Calendar />)

    const full = dayButton('Friday, 25 December 2026')
    expect(full).toHaveAccessibleName(/, no free times$/)
    expect(full).toHaveAttribute('aria-disabled', 'true')
    await user.click(full)
    expect(picked).not.toHaveBeenCalled()
    expect(dayButton('Friday, 1 January 2027')).toHaveAccessibleName(/, 1 free time$/)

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

  it('has nothing to pick, and starts at today, when there are no free days', async () => {
    const user = userEvent.setup()
    render(<Calendar days={[]} />)

    expect(weeks()).toHaveLength(5)
    expect(screen.queryByRole('button', { name: /, \d+ free times?$/ })).toBeNull()
    expect(chosenCells()).toHaveLength(0)
    expect(tabStop()).toBe('2026-12-23')

    await user.tab()
    await user.keyboard('{ArrowRight}{Enter}')
    expect(dayButton('Thursday, 24 December 2026')).toHaveFocus()
    expect(picked).not.toHaveBeenCalled()
  })

  it('moves by day, week, week end and four weeks with the keyboard, then picks', async () => {
    const user = userEvent.setup()
    render(<Calendar />)

    await user.tab()
    expect(dayButton('Thursday, 24 December 2026')).toHaveFocus()

    const press = async (key: string, name: string) => {
      await user.keyboard(key)
      expect(dayButton(name)).toHaveFocus()
    }
    await press('{ArrowRight}', 'Friday, 25 December 2026')
    await press('{ArrowLeft}', 'Thursday, 24 December 2026')
    // The week above is over: it stays.
    await press('{ArrowUp}', 'Thursday, 24 December 2026')
    await press('{ArrowDown}', 'Thursday, 31 December 2026')
    await press('{ArrowDown}', 'Thursday, 7 January 2027')
    await press('{Home}', 'Monday, 4 January 2027')
    await press('{End}', 'Sunday, 10 January 2027')
    // As many of the four weeks as there are, on the same weekday.
    await press('{PageDown}', 'Sunday, 17 January 2027')
    await press('{PageUp}', 'Sunday, 27 December 2026')
    await press('{PageDown}', 'Sunday, 17 January 2027')
    expect(tabStop()).toBe('2027-01-17')
    expect(picked).not.toHaveBeenCalled()

    await press('{PageUp}', 'Sunday, 27 December 2026')
    await press('{ArrowLeft}', 'Saturday, 26 December 2026')
    await user.keyboard('{Enter}')
    expect(picked).toHaveBeenLastCalledWith('2026-12-26')
    expect(dayButton('Saturday, 26 December 2026')).toHaveFocus()
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    await user.keyboard(' ')
    expect(picked).toHaveBeenLastCalledWith('2026-12-24')
  })

  it('keeps the keys inside the grid at both ends', async () => {
    const user = userEvent.setup()
    render(<Calendar days={[day('2026-12-23'), day('2027-01-22')]} />)
    const press = async (key: string, name: string) => {
      await user.keyboard(key)
      expect(dayButton(name)).toHaveFocus()
    }

    await user.tab()
    for (const key of ['{ArrowLeft}', '{ArrowUp}', '{PageUp}', '{Home}']) {
      await press(key, 'Wednesday, 23 December 2026')
    }
    // All four weeks fit from the first day.
    await press('{PageDown}', 'Wednesday, 20 January 2027')
    await press('{End}', 'Friday, 22 January 2027')
    for (const key of ['{ArrowRight}', '{ArrowDown}', '{PageDown}', '{End}']) {
      await press(key, 'Friday, 22 January 2027')
    }
  })

  it('goes by the pro’s time zone, not the browser’s', () => {
    // New Year's Eve in Los Angeles, already New Year's Day in India.
    vi.stubEnv('TZ', 'America/Los_Angeles')
    vi.setSystemTime(new Date('2026-12-31T20:00:00Z'))
    expect(new Date().getDate()).toBe(31)
    render(<Calendar days={[day('2027-01-02')]} />)

    expect(title()).toHaveTextContent('January 2027')
    expect(dayButton('Friday, 1 January 2027')).toHaveAttribute('aria-current', 'date')
    expect(screen.getByRole('grid').querySelectorAll('[aria-current="date"]')).toHaveLength(1)
    expect(weeks()[0]).toEqual(['', '', '', '', '1 Jan', '2', '3'])
    const cell = dayButton('Saturday, 2 January 2027').closest('td') as HTMLTableCellElement
    expect(cell.cellIndex).toBe(5)
    expect(cell).toHaveAttribute('aria-selected', 'true')
  })
})
