// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { AnyFileAttachmentCard } from '../src/client/AttachmentCard.tsx'

afterEach(cleanup)

describe('AnyFileAttachmentCard', () => {
  it('renders file metadata and an inline disposition badge', () => {
    render(
      <AnyFileAttachmentCard
        name="hello.js"
        mediaType="text/javascript"
        family="text"
        bytes={27}
        textChars={27}
        disposition="inline"
      />,
    )
    expect(screen.getByText('hello.js')).toBeDefined()
    expect(screen.getByText('text/javascript')).toBeDefined()
    expect(screen.getByText('Inline')).toBeDefined()
    // The text row is present when textChars > 0
    expect(screen.getByText('27 chars')).toBeDefined()
  })

  it('shows (unnamed) when no name is provided', () => {
    render(
      <AnyFileAttachmentCard
        mediaType="application/octet-stream"
        family="binary"
        bytes={6}
        textChars={0}
        disposition="reference"
      />,
    )
    expect(screen.getByText('(unnamed)')).toBeDefined()
    expect(screen.getByText('Reference')).toBeDefined()
  })

  it('hides the text row when textChars is 0', () => {
    render(
      <AnyFileAttachmentCard
        name="blob.bin"
        mediaType="application/octet-stream"
        family="binary"
        bytes={42}
        textChars={0}
        disposition="reference"
      />,
    )
    // "chars" should not appear anywhere in the card when textChars is 0
    expect(screen.queryByText('0 chars')).toBeNull()
  })

  it('renders a remove button and fires onRemove when clicked', () => {
    let removed = false
    render(
      <AnyFileAttachmentCard
        name="removable.txt"
        mediaType="text/plain"
        family="text"
        bytes={10}
        textChars={10}
        disposition="inline"
        onRemove={() => { removed = true }}
      />,
    )
    const btn = screen.getByLabelText('Remove attachment')
    fireEvent.click(btn)
    expect(removed).toBe(true)
  })

  it('does not render a remove button when onRemove is absent', () => {
    render(
      <AnyFileAttachmentCard
        name="readonly.txt"
        mediaType="text/plain"
        family="text"
        bytes={10}
        textChars={10}
        disposition="inline"
      />,
    )
    const buttons = screen.queryAllByRole('button')
    expect(buttons.length).toBe(0)
  })

  it('shows Summary badge for summary disposition', () => {
    render(
      <AnyFileAttachmentCard
        name="big.txt"
        mediaType="text/plain"
        family="text"
        bytes={50000}
        textChars={50000}
        disposition="summary"
      />,
    )
    expect(screen.getByText('Summary')).toBeDefined()
  })

  it('renders the correct byte format for different sizes', () => {
    const { rerender } = render(
      <AnyFileAttachmentCard
        name="small.txt"
        mediaType="text/plain"
        family="text"
        bytes={512}
        textChars={512}
        disposition="inline"
      />,
    )
    expect(screen.getByText('512 B')).toBeDefined()

    rerender(
      <AnyFileAttachmentCard
        name="medium.txt"
        mediaType="text/plain"
        family="text"
        bytes={2048}
        textChars={2048}
        disposition="inline"
      />,
    )
    expect(screen.getByText('2.0 KB')).toBeDefined()
  })
})
