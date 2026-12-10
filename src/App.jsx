import { useCallback, useEffect, useRef, useState } from 'react'
import { parseOsis, toOsis, parseTyped } from './ref.js'
import { matchTopics } from './topics.js'
import TopBar from './components/TopBar.jsx'
import Sidebar from './components/Sidebar.jsx'
import Reader from './components/Reader.jsx'
import NamePanel from './components/NamePanel.jsx'
import PatternsPanel from './components/PatternsPanel.jsx'
import TabBar from './components/TabBar.jsx'
import { VersionContext, savedVersion } from './version.js'
import { loadLastRead } from './lastRead.js'

// With no verse in the URL, open on a chapter (no verse selected) and the topic list.
const DEFAULT = { book: 'John', chapter: 3 }

// Phones show the study panel as a drop-down sheet; wider screens as a column beside the text.
const isPhone = () => matchMedia('(max-width: 900px)').matches

function readHash() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''))
  if (!h) {
    // No link: pick up where the reader left off. scrollTo positions without selecting.
    const last = loadLastRead()
    return last ? { book: last.book, chapter: last.chapter, scrollTo: last.verse } : DEFAULT
  }
  try {
    const ref = parseOsis(h)
    return ref.book && ref.chapter ? ref : DEFAULT
  } catch {
    return DEFAULT
  }
}

export default function App() {
  const [focus, setFocus] = useState(readHash)
  // The verse whose cross-references the sidebar shows.
  const [selected, setSelected] = useState(() => (focus.verse ? { book: focus.book, chapter: focus.chapter, verse: focus.verse } : null))
  // A link to a specific verse opens straight to its cross-references.
  // The topic list by default; a verse in the URL opens straight to its cross-references.
  const [panel, setPanel] = useState({ tab: focus.verse ? 'xref' : 'topics', topicId: null, query: '' })
  // Whether the study panel (Books, Topics, Cross-references, Notes) is showing. Open beside the
  // text on wide screens; on phones it only opens when asked.
  const [panelOpen, setPanelOpen] = useState(() => !isPhone())
  const showPanel = useCallback((tab, extra = {}) => {
    setPanel((p) => ({ ...p, tab, ...extra }))
    setPanelOpen(true)
  }, [])
  // Translation (NLT or KJV), remembered on this device.
  const [version, setVersionState] = useState(savedVersion)
  const setVersion = useCallback((v) => {
    setVersionState(v)
    try { localStorage.setItem('version', v) } catch {}
  }, [])
  // Short windows show Patterns as a tray from the bottom.
  const [trayOpen, setTrayOpen] = useState(false)
  // Height the Patterns panel was dragged to (px), remembered between visits; null = default.
  const [patHeight, setPatHeight] = useState(() => {
    try {
      return +localStorage.getItem('patternsHeight') || null
    } catch {
      return null
    }
  })
  const [resizing, setResizing] = useState(false)
  const savePatHeight = useCallback((h) => {
    setPatHeight(h)
    try {
      h ? localStorage.setItem('patternsHeight', String(Math.round(h))) : localStorage.removeItem('patternsHeight')
    } catch {}
  }, [])
  // Name tapped in the reader: { ids, nt } shown in the right panel.
  const [nameView, setNameView] = useState(null)
  // Hash the app set itself, so in-app navigation isn't mistaken for a followed link.
  const ownHash = useRef(null)

  useEffect(() => {
    const onHash = () => {
      const ref = readHash()
      setFocus(ref)
      if (location.hash === ownHash.current || !ref.verse) return
      setSelected({ book: ref.book, chapter: ref.chapter, verse: ref.verse })
      setPanel((p) => ({ ...p, tab: 'xref' }))
      if (!isPhone()) setPanelOpen(true)
    }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])

  const open = useCallback((ref, { showRefs = true } = {}) => {
    ownHash.current = `#/${toOsis(ref)}`
    location.hash = ownHash.current
    // A new object re-triggers scroll-to-verse even when the hash is unchanged.
    setFocus({ ...ref })
    if (ref.verse && showRefs) setSelected({ book: ref.book, chapter: ref.chapter, verse: ref.verse })
    // On a phone, get the sheet out of the way so the passage is visible.
    if (isPhone()) setPanelOpen(false)
  }, [])

  const closeNames = useCallback(() => setNameView(null), [])

  const selectVerse = useCallback((v) => {
    setSelected(v)
    // Deselecting leaves the panel where it is. On wide screens the column follows the selection;
    // on phones nothing pops open (the Cross-references tab shows a dot instead).
    if (!v || isPhone()) return
    setPanel((p) => ({ ...p, tab: 'xref' }))
  }, [])

  // Tapping a tab shows it; tapping the tab that's already showing hides the panel.
  const toggleTab = useCallback(
    (tab) => {
      if (panelOpen && panel.tab === tab) setPanelOpen(false)
      else showPanel(tab)
    },
    [panelOpen, panel.tab, showPanel],
  )

  const lookup = useCallback(
    (input) => {
      const q = input.trim()
      if (!q) return
      const ref = parseTyped(q)
      if (ref) {
        open(ref)
        if (ref.verse) setPanel((p) => ({ ...p, tab: 'xref' }))
        return
      }
      const [topic] = matchTopics(q)
      if (topic) return showPanel('topics', { topicId: topic.id, query: '' })
      showPanel('search', { query: q })
    },
    [open, showPanel],
  )

  return (
    <VersionContext.Provider value={version}>
    <div
      className={`app ${panelOpen ? 'panel-open' : ''} ${nameView ? 'names-open' : ''} ${trayOpen ? 'tray-open' : ''} ${resizing ? 'resizing' : ''}`}
      style={patHeight ? { '--pat-open-h': `${patHeight}px` } : undefined}
    >
      <TopBar
        focus={focus}
        onLookup={lookup}
        onOpenTopic={(id) => showPanel('topics', { topicId: id, query: '' })}
        onHome={() => {
          setSelected(null)
          setPanel({ tab: 'topics', topicId: null, query: '' })
          setPanelOpen(!isPhone())
        }}
        version={version}
        onVersion={setVersion}
        booksOpen={panelOpen && panel.tab === 'books'}
        onBooks={() => toggleTab('books')}
      />
      <TabBar panel={panel} open={panelOpen} refsWaiting={!!selected} onTab={toggleTab} />
      <div className="workspace">
        <Sidebar
          panel={panel}
          setPanel={setPanel}
          selected={selected}
          focus={focus}
          onOpen={open}
          onNavigate={(ref) => open(ref, { showRefs: false })}
          onClose={() => setPanelOpen(false)}
          open={panelOpen}
        />
        <div className="scrim" onClick={() => setPanelOpen(false)} />
        <Reader
          focus={focus}
          onSelectVerse={selectVerse}
          onNavigate={(ref) => open(ref, { showRefs: false })}
          onName={(ids, nt) => setNameView({ ids, nt })}
          onNumber={(number, word) => setNameView({ number, word })}
        />
        <NamePanel view={nameView} onClose={closeNames} onOpen={(ref) => open(ref)} />
      </div>
      <PatternsPanel
        focus={focus}
        trayOpen={trayOpen}
        onToggleTray={setTrayOpen}
        onResize={setPatHeight}
        onResizeEnd={savePatHeight}
        onResizing={setResizing}
        onOpen={(ref) => {
          open(ref)
          // In tray mode, get out of the way so the passage is visible.
          if (matchMedia('(max-height: 767px)').matches) setTrayOpen(false)
        }}
      />
    </div>
    </VersionContext.Provider>
  )
}
