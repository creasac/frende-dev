'use client'

import type { ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'

type SafeHref = {
  href: string
  isExternal: boolean
}

const SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+\-.]*:/
const ALLOWED_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])

function isAllowedRelativeHref(href: string): boolean {
  if (href.startsWith('//')) {
    return false
  }

  return (
    href.startsWith('/') ||
    href.startsWith('./') ||
    href.startsWith('../') ||
    href.startsWith('#') ||
    href.startsWith('?')
  )
}

function getSafeMarkdownHref(rawHref?: string): SafeHref | null {
  if (!rawHref) {
    return null
  }

  const href = rawHref.trim()
  if (!href) {
    return null
  }

  if (SCHEME_PATTERN.test(href)) {
    try {
      const parsed = new URL(href)
      if (!ALLOWED_LINK_PROTOCOLS.has(parsed.protocol)) {
        return null
      }
      return { href, isExternal: true }
    } catch {
      return null
    }
  }

  if (!isAllowedRelativeHref(href)) {
    return null
  }

  return { href, isExternal: false }
}

function nodeTextContent(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
  }

  if (Array.isArray(node)) {
    return node.map((part) => nodeTextContent(part)).join('')
  }

  return ''
}

function convertMathDelimiters(text: string): string {
  const withDisplayMath = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, expression: string) => {
    return `\n$$\n${expression}\n$$\n`
  })

  return withDisplayMath.replace(/\\\(([\s\S]+?)\\\)/g, (_, expression: string) => {
    return `$${expression}$`
  })
}

function normalizeMathDelimiters(content: string): string {
  let normalized = ''
  let cursor = 0

  while (cursor < content.length) {
    if (content.startsWith('```', cursor)) {
      const fenceClose = content.indexOf('```', cursor + 3)
      if (fenceClose === -1) {
        normalized += content.slice(cursor)
        break
      }

      normalized += content.slice(cursor, fenceClose + 3)
      cursor = fenceClose + 3
      continue
    }

    if (content[cursor] === '`') {
      const inlineClose = content.indexOf('`', cursor + 1)
      if (inlineClose === -1) {
        normalized += convertMathDelimiters(content.slice(cursor))
        break
      }

      normalized += content.slice(cursor, inlineClose + 1)
      cursor = inlineClose + 1
      continue
    }

    const nextFence = content.indexOf('```', cursor)
    const nextInline = content.indexOf('`', cursor)

    let nextBoundary = content.length
    if (nextFence !== -1 && nextFence < nextBoundary) {
      nextBoundary = nextFence
    }
    if (nextInline !== -1 && nextInline < nextBoundary) {
      nextBoundary = nextInline
    }

    normalized += convertMathDelimiters(content.slice(cursor, nextBoundary))
    cursor = nextBoundary
  }

  return normalized
}

export default function MarkdownMessage({
  content,
  className = '',
}: {
  content: string
  className?: string
}) {
  const normalizedContent = normalizeMathDelimiters(content)
  const containerClass = ['[&>*+*]:mt-2', className].filter(Boolean).join(' ')
  const components: Components = {
    p({ children }) {
      return <p className="text-sm leading-relaxed">{children}</p>
    },
    ul({ children }) {
      return <ul className="list-disc list-inside space-y-1 text-sm leading-relaxed">{children}</ul>
    },
    ol({ children }) {
      return <ol className="list-decimal list-inside space-y-1 text-sm leading-relaxed">{children}</ol>
    },
    li({ children }) {
      return <li>{children}</li>
    },
    h1({ children }) {
      return <h1 className="text-lg font-semibold leading-tight">{children}</h1>
    },
    h2({ children }) {
      return <h2 className="text-base font-semibold leading-tight">{children}</h2>
    },
    h3({ children }) {
      return <h3 className="text-sm font-semibold leading-tight">{children}</h3>
    },
    blockquote({ children }) {
      return <blockquote className="border-l-2 border-gray-400 pl-3 italic">{children}</blockquote>
    },
    pre({ children }) {
      return (
        <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs text-gray-100">
          {children}
        </pre>
      )
    },
    code({ className: codeClassName, children, ...props }) {
      const isBlockCode = Boolean(codeClassName?.includes('language-'))
        || nodeTextContent(children).includes('\n')
      if (isBlockCode) {
        return (
          <code className={codeClassName} {...props}>
            {children}
          </code>
        )
      }

      return (
        <code
          className="rounded bg-gray-100 px-1 py-0.5 text-xs font-mono text-gray-700"
          {...props}
        >
          {children}
        </code>
      )
    },
    a({ href, children }) {
      const safeHref = getSafeMarkdownHref(href)
      if (!safeHref) {
        return <>{children}</>
      }

      if (safeHref.isExternal) {
        return (
          <a
            href={safeHref.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-azure underline"
          >
            {children}
          </a>
        )
      }

      return (
        <a href={safeHref.href} className="text-azure underline">
          {children}
        </a>
      )
    },
  }

  return (
    <div className={containerClass}>
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={components}
      >
        {normalizedContent}
      </ReactMarkdown>
    </div>
  )
}
