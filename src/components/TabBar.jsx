import { accountsEnabled } from '../account.js'

// The study tabs under the header. Tapping a tab shows its panel; tapping the open tab hides it.
// Friends needs accounts, so it only appears when they're set up.
const TABS = [
  ['topics', 'Topics'],
  ['patterns', 'Patterns'],
  ['xref', 'Cross-references', 'Cross-refs'], // the short name on phones
  ['notes', 'Notes'],
  ...(accountsEnabled ? [['friends', 'Friends']] : []),
]

export default function TabBar({ panel, open, refsWaiting, onTab }) {
  const tabs = panel.query ? [...TABS, ['search', 'Search']] : TABS
  return (
    <nav className="tabbar" role="tablist" aria-label="Study">
      {tabs.map(([id, name, short]) => {
        const on = open && panel.tab === id
        return (
          <button key={id} role="tab" aria-selected={on} aria-expanded={on} className={on ? 'on' : ''} onClick={() => onTab(id)}>
            {short ? (
              <>
                <span className="tab-full">{name}</span>
                <span className="tab-short" aria-hidden="true">{short}</span>
              </>
            ) : (
              name
            )}
            {/* A verse was selected; its cross-references are ready to look at. */}
            {id === 'xref' && refsWaiting && !on && <span className="tab-dot" aria-label="(new)" />}
          </button>
        )
      })}
    </nav>
  )
}
