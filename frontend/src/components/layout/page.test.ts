import { describe, expect, it } from 'vitest'

/**
 * Pages take their width and side padding from `Page`, so they can't drift apart. This fails when
 * a file outside the layout centres something at a width of its own.
 */

const sources = import.meta.glob<string>(
  ['/src/**/*.tsx', '!/src/**/*.test.tsx', '!/src/components/layout/**', '!/src/components/ui/**'],
  { query: '?raw', import: 'default', eager: true }
)

/** Centred on purpose inside a page: not a page container. */
const ALLOWED: Record<string, string[]> = {
  // The sample booking sits centred under the hero's words until there is room beside them.
  '/src/pages/landing/landing-page.tsx': ['mx-auto w-full max-w-md lg:mr-0'],
}

/** Every `className={…}`, `cn(…)` and string that both centres and caps a width. */
function containersIn(source: string): string[] {
  const chunks = [...(source.match(/(["'`])(?:(?!\1)[^\\\n])*\1/g) ?? [])].map((s) =>
    s.slice(1, -1)
  )
  for (const opening of source.matchAll(/className=\{|\bcn\(/g)) {
    let depth = 1
    let end = opening.index + opening[0].length
    for (; end < source.length && depth > 0; end++) {
      if (source[end] === '{' || source[end] === '(') depth++
      if (source[end] === '}' || source[end] === ')') depth--
    }
    chunks.push(source.slice(opening.index, end))
  }
  return chunks.filter((chunk) => /(?<![\w-])m[x]?-auto\b/.test(chunk) && /\bmax-w-/.test(chunk))
}

describe('page containers', () => {
  it('are set by Page alone', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50)
    const own = Object.entries(sources).flatMap(([file, source]) =>
      containersIn(source)
        .filter((found) => !ALLOWED[file]?.includes(found))
        .map((found) => `${file}: ${found}`)
    )
    expect(own, 'use <Page> from @/components/layout/page').toEqual([])
  })

  it('are found however the classes are written', () => {
    expect(containersIn('<div className="mx-auto w-full max-w-3xl px-5" />')).toHaveLength(1)
    expect(containersIn("cn('mx-auto', wide ? 'max-w-4xl' : 'max-w-3xl')")).toHaveLength(1)
    expect(containersIn('<div className={`m-auto ${narrow} sm:max-w-[40rem]`} />')).not.toEqual([])
    expect(containersIn('<p className="max-w-prose" /><div className="mx-auto" />')).toEqual([])
  })
})
