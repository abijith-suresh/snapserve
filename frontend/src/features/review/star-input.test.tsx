import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { StarInput } from './star-input'

function Harness({ onChange, error }: { onChange?: (n: number) => void; error?: string }) {
  const [value, setValue] = useState(0)
  return (
    <StarInput
      legend="Your rating"
      value={value}
      error={error}
      onChange={(rating) => {
        setValue(rating)
        onChange?.(rating)
      }}
    />
  )
}

describe('the star input', () => {
  it('is a named radio group of five, with nothing chosen at first', () => {
    render(<Harness />)

    expect(screen.getByRole('group', { name: 'Your rating' })).toBeInTheDocument()
    const stars = screen.getAllByRole('radio')
    expect(stars.map((star) => star.closest('label')?.textContent)).toEqual([
      '1 star, poor',
      '2 stars, fair',
      '3 stars, good',
      '4 stars, very good',
      '5 stars, excellent',
    ])
    for (const star of stars) expect(star).not.toBeChecked()
  })

  it('chooses by click or tap, and moves with the arrow keys', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChange={onChange} />)

    await user.click(screen.getByRole('radio', { name: '4 stars, very good' }))
    expect(screen.getByRole('radio', { name: '4 stars, very good' })).toBeChecked()
    expect(screen.getByText('Very good')).toBeInTheDocument()

    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: '5 stars, excellent' })).toBeChecked()
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(screen.getByRole('radio', { name: '3 stars, good' })).toBeChecked()
    expect(onChange.mock.calls.map(([n]) => n)).toEqual([4, 5, 4, 3])
  })

  it('is one tab stop, and ties an error to its stars', async () => {
    const user = userEvent.setup()
    render(
      <>
        <Harness error="Choose a star rating" />
        <button type="button">After</button>
      </>
    )

    await user.tab()
    expect(screen.getByRole('radio', { name: '1 star, poor' })).toHaveFocus()
    expect(screen.getByRole('radio', { name: '1 star, poor' })).toHaveAccessibleDescription(
      'Choose a star rating'
    )
    await user.tab()
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus()
  })
})
