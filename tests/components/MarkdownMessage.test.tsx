import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'

import MarkdownMessage from '@/components/ai/MarkdownMessage'

describe('MarkdownMessage', () => {
  it('renders heading markdown', () => {
    render(<MarkdownMessage content="### The Mathematical Mechanism" />)
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'The Mathematical Mechanism',
      })
    ).toBeInTheDocument()
  })

  it('renders inline math', () => {
    const { container } = render(
      <MarkdownMessage content={'The gradient is $\\nabla f(\\theta)$.'} />
    )

    expect(container.querySelector('.katex')).toBeInTheDocument()
  })

  it('renders block math', () => {
    const { container } = render(
      <MarkdownMessage
        content={
          [
            '$$',
            '\\int_0^1 x^2 \\, dx',
            '$$',
          ].join('\n')
        }
      />
    )

    expect(container.querySelector('.katex-display')).toBeInTheDocument()
  })

  it('converts \\(...\\) and \\[...\\] delimiters to renderable math', () => {
    const { container } = render(
      <MarkdownMessage
        content={
          [
            'Inline: \\(x^2\\)',
            '',
            '\\[',
            'x^2 + y^2',
            '\\]',
          ].join('\n')
        }
      />
    )

    expect(container.querySelectorAll('.katex').length).toBeGreaterThan(1)
    expect(container.querySelector('.katex-display')).toBeInTheDocument()
  })

  it('does not convert math delimiters inside inline or fenced code', () => {
    const content = [
      'Inline code: `\\(x^2\\)`',
      '',
      '```text',
      '\\(y^2\\)',
      '\\[z^2\\]',
      '[Play](/play/translate)',
      '```',
    ].join('\n')

    const { container } = render(<MarkdownMessage content={content} />)

    expect(container.querySelector('.katex')).not.toBeInTheDocument()
    expect(container.textContent).toContain('\\(x^2\\)')
    expect(container.textContent).toContain('\\(y^2\\)')
    expect(container.textContent).toContain('\\[z^2\\]')
    expect(screen.queryByRole('link', { name: 'Play' })).not.toBeInTheDocument()
  })

  it('renders relative links', () => {
    render(<MarkdownMessage content="[Play](/play/translate)" />)
    const link = screen.getByRole('link', { name: 'Play' })
    expect(link).toHaveAttribute('href', '/play/translate')
    expect(link).not.toHaveAttribute('target')
  })

  it('renders https links', () => {
    render(<MarkdownMessage content="[Docs](https://example.com/docs)" />)
    const link = screen.getByRole('link', { name: 'Docs' })
    expect(link).toHaveAttribute('href', 'https://example.com/docs')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('renders mailto links', () => {
    render(<MarkdownMessage content="[Email](mailto:test@example.com)" />)
    const link = screen.getByRole('link', { name: 'Email' })
    expect(link).toHaveAttribute('href', 'mailto:test@example.com')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('blocks javascript scheme links', () => {
    render(<MarkdownMessage content="[Click me](javascript:evil)" />)
    expect(screen.queryByRole('link', { name: 'Click me' })).not.toBeInTheDocument()
    expect(screen.getByText('Click me')).toBeInTheDocument()
  })

  it('blocks non-allowlisted schemes', () => {
    render(<MarkdownMessage content="[Inline](data:text/html;base64,abcd)" />)
    expect(screen.queryByRole('link', { name: 'Inline' })).not.toBeInTheDocument()
    expect(screen.getByText('Inline')).toBeInTheDocument()
  })

  it('blocks protocol-relative links', () => {
    render(<MarkdownMessage content="[External](//evil.example.com)" />)
    expect(screen.queryByRole('link', { name: 'External' })).not.toBeInTheDocument()
    expect(screen.getByText('External')).toBeInTheDocument()
  })
})
