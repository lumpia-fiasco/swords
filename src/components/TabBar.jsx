// The study tabs under the header. Tapping a tab shows its panel; tapping the open tab hides it.
const TABS = [
  ['topics', 'Topics'],
  ['patterns', 'Patterns'],
  ['xref', 'Cross-references'],
  ['notes', 'Notes'],
]

export default function TabBar({ panel, open, refsWaiting, onTab }) {
  const tabs = panel.query ? [...TABS, ['search', 'Search']] : TABS
  return (
    <nav className="tabbar" role="tablist" aria-label="Study">
      {tabs.map(([id, name]) => {
        const on = open && panel.tab === id
        return (
          <button key={id} role="tab" aria-selected={on} aria-expanded={on} className={on ? 'on' : ''} onClick={() => onTab(id)}>
            {name}
            {/* A verse was selected; its cross-references are ready to look at. */}
            {id === 'xref' && refsWaiting && !on && <span className="tab-dot" aria-label="(new)" />}
          </button>
        )
      })}
    </nav>
  )
}
