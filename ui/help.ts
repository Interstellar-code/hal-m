// The "i" Help button beside each page title (every page but the Map, whose title is not drawn): a small popover with
// that page's help lines and, at the foot, what this dashboard is running on. One button, one popover per page; Esc or
// a click anywhere else closes it. Nothing here is page-specific: app.ts passes the lines.

/** Puts an "i" button after the page's <h1> and wires a popover that shows `lines()` and `about()`. */
export function installHelp(heading: HTMLElement, name: string, lines: () => readonly string[], about: () => readonly string[]): void {
  if (heading.parentElement?.classList.contains('title-wrap')) return
  const wrap = document.createElement('span')
  wrap.className = 'title-wrap'
  heading.replaceWith(wrap)
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'help-i'
  button.textContent = 'i'
  button.setAttribute('aria-label', 'Help for this page')
  button.setAttribute('aria-expanded', 'false')
  const pop = document.createElement('div')
  pop.className = 'help-pop'
  pop.setAttribute('role', 'dialog')
  pop.setAttribute('aria-label', `${name} help`)
  pop.hidden = true
  wrap.append(heading, button, pop)

  const close = () => {
    pop.hidden = true
    button.setAttribute('aria-expanded', 'false')
    document.removeEventListener('click', outside, true)
    document.removeEventListener('keydown', escape, true)
  }
  const outside = (event: Event) => {
    if (!wrap.contains(event.target as Node)) close()
  }
  const escape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    close()
    button.focus()
  }
  button.addEventListener('click', () => {
    if (!pop.hidden) return close()
    const body: HTMLElement[] = []
    for (const line of lines()) {
      const p = document.createElement('p')
      p.textContent = line
      body.push(p)
    }
    const foot = about().filter(line => line !== '')
    if (foot.length > 0) {
      const small = document.createElement('p')
      small.className = 'help-about'
      small.textContent = foot.join(' · ')
      body.push(small)
    }
    pop.replaceChildren(...body)
    pop.hidden = false
    button.setAttribute('aria-expanded', 'true')
    document.addEventListener('click', outside, true)
    document.addEventListener('keydown', escape, true)
  })
}
