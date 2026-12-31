import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Crown,
  Download,
  Eye,
  EyeOff,
  Info,
  Plus,
  RotateCcw,
  Shuffle,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { categories, type CategoryId } from './data/wordBank'
import './App.css'

type Player = { id: string; name: string }
type Screen = 'setup' | 'reveal' | 'clues' | 'vote' | 'guess' | 'result'
type VoteStyle = 'group' | 'secret'
type RoundLength = 60 | 90 | 120 | 0
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

type Game = {
  word: string
  category: string
  roles: Record<string, 'crew' | 'imposter'>
  alive: string[]
  imposters: string[]
  round: number
  revealIndex: number
  clueOrder: string[]
  voteStyle: VoteStyle
  lastChance: boolean
  ballots: Record<string, string>
  candidates: string[]
  tiebreak: boolean
  caughtId: string | null
  winner: 'crew' | 'imposter' | null
  winReason: string
}

const PLAYER_KEY = 'imposter-who-players'
const USED_KEY = 'imposter-who-used-words'
const SOUND_KEY = 'imposter-who-sound'
const defaultPlayers = ['Alex', 'Jordan', 'Sam', 'Taylor']

function readPlayers(): Player[] {
  try {
    const saved = localStorage.getItem(PLAYER_KEY)
    const names = saved ? JSON.parse(saved) : defaultPlayers
    if (!Array.isArray(names)) return defaultPlayers.map((name) => ({ id: crypto.randomUUID(), name }))
    return names
      .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
      .slice(0, 12)
      .map((name) => ({ id: crypto.randomUUID(), name: name.trim() }))
  } catch {
    return defaultPlayers.map((name) => ({ id: crypto.randomUUID(), name }))
  }
}

function readUsedWords(): Record<string, string[]> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(USED_KEY) ?? '{}')
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(
        Object.entries(value).map(([id, words]) => [
          id,
          Array.isArray(words) ? words.filter((word): word is string => typeof word === 'string') : [],
        ]),
      )
    }
  } catch {
    return {}
  }
  return {}
}

function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

function shuffled<T>(items: T[]): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

function App() {
  const [players, setPlayers] = useState<Player[]>(readPlayers)
  const [newName, setNewName] = useState('')
  const [selectedCategories, setSelectedCategories] = useState<CategoryId[]>([])
  const [customMode, setCustomMode] = useState(false)
  const [customWord, setCustomWord] = useState('')
  const [imposterCount, setImposterCount] = useState(1)
  const [categoryHint, setCategoryHint] = useState(true)
  const [lastChance, setLastChance] = useState(true)
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem(SOUND_KEY) !== 'false')
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [installHelpOpen, setInstallHelpOpen] = useState(false)
  const [installError, setInstallError] = useState('')
  const [appInstalled, setAppInstalled] = useState(() => {
    const browser = navigator as Navigator & { standalone?: boolean }
    return window.matchMedia('(display-mode: standalone)').matches || browser.standalone === true
  })
  const [screen, setScreen] = useState<Screen>('setup')
  const [game, setGame] = useState<Game | null>(null)
  const [usedWords, setUsedWords] = useState<Record<string, string[]>>(readUsedWords)
  const [voteStyle, setVoteStyle] = useState<VoteStyle>('group')
  const [selectedSuspect, setSelectedSuspect] = useState('')
  const [timerLength, setTimerLength] = useState<RoundLength>(90)
  const [secondsLeft, setSecondsLeft] = useState(90)
  const [timerRunning, setTimerRunning] = useState(true)
  const [guess, setGuess] = useState('')
  const [guessError, setGuessError] = useState('')

  const maxImposters = Math.max(0, Math.min(2, Math.floor((players.length - 1) / 2)))
  const currentPlayer = game ? players.find((player) => player.id === game.alive[game.revealIndex]) : undefined
  const activeNames = useMemo(
    () => new Map(players.map((player) => [player.id, player.name])),
    [players],
  )

  useEffect(() => {
    localStorage.setItem(PLAYER_KEY, JSON.stringify(players.map((player) => player.name)))
  }, [players])

  useEffect(() => {
    localStorage.setItem(USED_KEY, JSON.stringify(usedWords))
  }, [usedWords])

  useEffect(() => {
    localStorage.setItem(SOUND_KEY, String(soundOn))
  }, [soundOn])

  useEffect(() => {
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const handleInstalled = () => {
      setAppInstalled(true)
      setInstallPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', handleInstallPrompt)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  useEffect(() => {
    if (!game || screen !== 'clues' || timerLength === 0 || !timerRunning || secondsLeft <= 0) return
    const timer = window.setTimeout(() => setSecondsLeft((remaining) => Math.max(remaining - 1, 0)), 1000)
    return () => window.clearTimeout(timer)
  }, [game, screen, secondsLeft, timerLength, timerRunning])

  const playTone = (frequency = 560) => {
    if (!soundOn) return
    const AudioContextClass = window.AudioContext
    if (!AudioContextClass) return
    const context = new AudioContextClass()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.035, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.15)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + 0.15)
    oscillator.onended = () => void context.close()
  }

  const addPlayer = () => {
    const name = newName.trim()
    if (!name || players.length >= 12 || players.some((player) => player.name.toLowerCase() === name.toLowerCase())) return
    setPlayers([...players, { id: crypto.randomUUID(), name }])
    setNewName('')
  }

  const movePlayer = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= players.length) return
    const next = [...players]
    ;[next[index], next[target]] = [next[target], next[index]]
    setPlayers(next)
  }

  const removePlayer = (playerId: string) => {
    const nextPlayers = players.filter(({ id }) => id !== playerId)
    setPlayers(nextPlayers)
    const nextMaxImposters = Math.max(0, Math.min(2, Math.floor((nextPlayers.length - 1) / 2)))
    setImposterCount((current) => Math.max(1, Math.min(current, nextMaxImposters)))
  }

  const startGame = (samePlayers = false) => {
    const activePlayers = samePlayers ? players : shuffled(players)
    const safeCount = Math.min(imposterCount, Math.floor((activePlayers.length - 1) / 2))
    if (activePlayers.length < 3 || safeCount < 1) return
    let word = ''
    let category = ''
    if (customMode && !samePlayers) {
      word = customWord.trim()
      category = 'Custom Word'
      if (!word) return
    } else {
      const ids = selectedCategories.length > 0
        ? selectedCategories
        : categories.map((item) => item.id)
      const collection = ids.flatMap((id) => {
        const group = categories.find((item) => item.id === id)
        return group ? group.words.map((value) => ({ value, id, label: group.name })) : []
      })
      if (collection.length === 0) return
      let available = collection.filter(({ value, id }) => !(usedWords[id] ?? []).includes(value))
      if (available.length === 0) {
        const reset: Record<string, string[]> = { ...usedWords }
        ids.forEach((id) => { reset[id] = [] })
        setUsedWords(reset)
        available = collection
      }
      const selected = randomItem(available)
      word = selected.value
      category = selected.label
      setUsedWords((previous) => ({ ...previous, [selected.id]: [...(previous[selected.id] ?? []), word] }))
    }
    const shuffledIds = shuffled(activePlayers.map((player) => player.id))
    const imposters = shuffled(shuffledIds).slice(0, safeCount)
    const roles = Object.fromEntries(shuffledIds.map((id) => [id, imposters.includes(id) ? 'imposter' : 'crew'])) as Game['roles']
    setVoteStyle('group')
    setTimerLength(90)
    setSecondsLeft(90)
    setTimerRunning(true)
    setGuess('')
    setGuessError('')
    setGame({
      word,
      category,
      roles,
      alive: shuffledIds,
      imposters,
      round: 1,
      revealIndex: 0,
      clueOrder: [],
      voteStyle: 'group',
      lastChance,
      ballots: {},
      candidates: [],
      tiebreak: false,
      caughtId: null,
      winner: null,
      winReason: '',
    })
    setScreen('reveal')
    playTone(440)
  }

  const closeReveal = () => {
    if (!game) return
    playTone(640)
    if (game.revealIndex + 1 < game.alive.length) {
      setGame({ ...game, revealIndex: game.revealIndex + 1 })
      return
    }
    const clueOrder = shuffled(game.alive)
    const firstPlayer = clueOrder[0]
    const rotatedOrder = [...clueOrder.slice(clueOrder.indexOf(firstPlayer)), ...clueOrder.slice(0, clueOrder.indexOf(firstPlayer))]
    setGame({ ...game, clueOrder: rotatedOrder, revealIndex: 0 })
    setSecondsLeft(timerLength)
    setTimerRunning(true)
    setScreen('clues')
  }

  const beginVote = () => {
    if (!game) return
    setGame({ ...game, voteStyle, ballots: {}, candidates: game.alive, tiebreak: false })
    setSelectedSuspect('')
    setScreen('vote')
  }

  const beginNextRound = (current: Game, eliminated: string[]) => {
    const alive = current.alive.filter((id) => !eliminated.includes(id))
    const remainingImposters = current.imposters.filter((id) => alive.includes(id))
    const crewCount = alive.length - remainingImposters.length
    if (remainingImposters.length === 0) {
      setGame({ ...current, alive, winner: 'crew', winReason: 'Every imposter was found.' })
      setScreen('result')
      return
    }
    if (remainingImposters.length >= crewCount) {
      setGame({ ...current, alive, winner: 'imposter', winReason: 'The imposters reached parity.' })
      setScreen('result')
      return
    }
    if (current.round >= 2) {
      setGame({ ...current, alive, winner: 'imposter', winReason: 'The imposters survived two rounds.' })
      setScreen('result')
      return
    }
    const nextOrder = shuffled(alive)
    setGame({
      ...current,
      alive,
      round: current.round + 1,
      clueOrder: nextOrder,
      ballots: {},
      candidates: alive,
      tiebreak: false,
      caughtId: null,
    })
    setSecondsLeft(timerLength)
    setTimerRunning(true)
    setScreen('clues')
  }

  const recordElimination = (current: Game, playerId: string) => {
    if (current.roles[playerId] === 'imposter' && current.lastChance) {
      setGame({ ...current, caughtId: playerId })
      setGuess('')
      setGuessError('')
      setScreen('guess')
      return
    }
    beginNextRound(current, [playerId])
  }

  const resolveBallots = (current: Game, ballots: Record<string, string>) => {
    const totals = new Map<string, number>()
    Object.values(ballots).forEach((candidate) => totals.set(candidate, (totals.get(candidate) ?? 0) + 1))
    const highest = Math.max(...totals.values())
    const tied = [...totals].filter(([, votes]) => votes === highest).map(([id]) => id)
    if (tied.length === 1) {
      recordElimination(current, tied[0])
      return
    }
    if (!current.tiebreak) {
      setGame({ ...current, ballots: {}, candidates: tied, tiebreak: true })
      setSelectedSuspect('')
      return
    }
    beginNextRound(current, [])
  }

  const submitBallot = (voterId: string) => {
    if (!game || !selectedSuspect) return
    const ballots = { ...game.ballots, [voterId]: selectedSuspect }
    setSelectedSuspect('')
    if (Object.keys(ballots).length === game.alive.length) {
      resolveBallots(game, ballots)
      return
    }
    setGame({ ...game, ballots })
  }

  const chooseGroupVote = (playerId: string) => {
    if (game) recordElimination(game, playerId)
  }

  const submitGuess = () => {
    if (!game || !game.caughtId) return
    if (!guess.trim()) {
      setGuessError('Enter a guess before revealing the word.')
      return
    }
    if (guess.trim().toLocaleLowerCase() === game.word.trim().toLocaleLowerCase()) {
      setGame({ ...game, winner: 'imposter', winReason: `${activeNames.get(game.caughtId)} guessed the secret word.` })
      setScreen('result')
      return
    }
    const caughtId = game.caughtId
    const eliminated = game.alive.filter((id) => id === caughtId)
    setGuessError('')
    beginNextRound(game, eliminated)
  }

  const currentVoter = game
    ? game.alive.find((id) => !game.ballots[id])
    : undefined

  const changeTimerLength = (length: RoundLength) => {
    setTimerLength(length)
    setSecondsLeft(length)
    setTimerRunning(length !== 0)
  }

  const displayTime = `${Math.floor(secondsLeft / 60).toString().padStart(2, '0')}:${(secondsLeft % 60).toString().padStart(2, '0')}`

  const handleInstall = async () => {
    setInstallError('')
    if (!installPrompt) {
      setInstallHelpOpen(true)
      return
    }
    try {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      setInstallPrompt(null)
      if (choice.outcome === 'accepted') setAppInstalled(true)
    } catch (error) {
      console.error('Could not open the app installation prompt:', error)
      setInstallError('The browser could not open its install prompt. Use the browser menu instructions below.')
      setInstallHelpOpen(true)
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => screen === 'setup' && setGame(null)} aria-label="Imposter Who home">
          <span className="brand-mark"><Eye size={19} strokeWidth={2.5} /></span>
          <span>imposter<span className="brand-who">who?</span></span>
        </button>
        <div className="topbar-right">
          {screen !== 'setup' && game && <span className="round-pill">ROUND {game.round} / 2</span>}
          <button className="install-button" onClick={() => void handleInstall()} disabled={appInstalled}>
            {appInstalled ? <Check size={15} /> : <Download size={15} />}
            <span>{appInstalled ? 'Installed' : 'Install app'}</span>
          </button>
          <button className="icon-button sound-button" onClick={() => setSoundOn((value) => !value)} aria-label={soundOn ? 'Mute sounds' : 'Enable sounds'}>
            {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <span className="sound-label">{soundOn ? 'SOUND ON' : 'SOUND OFF'}</span>
        </div>
      </header>

      <main className={`main-content ${screen !== 'setup' ? 'game-content' : ''}`}>
        {screen === 'setup' && (
          <div className="setup-layout">
            <section className="setup-main">
              <div className="eyebrow"><span className="eyebrow-dot" /> THE PARTY GAME OF BLUFFS</div>
              <h1>One word.<br /><span>One imposter.</span></h1>
              <p className="hero-copy">Everyone gets the same secret word. Except the imposter. Keep your cool, drop a clue, and find out who’s faking it.</p>

              <div className="panel players-panel">
                <div className="panel-heading">
                  <div className="section-title"><span className="step-number">01</span><div><h2>Who’s playing?</h2><p>Add 3–12 players. Names are saved for next time.</p></div></div>
                  <span className="count-pill">{players.length} / 12</span>
                </div>
                <form className="add-player" onSubmit={(event) => { event.preventDefault(); addPlayer() }}>
                  <input value={newName} onChange={(event) => setNewName(event.target.value)} maxLength={18} placeholder="Enter a player name" aria-label="Player name" />
                  <button type="submit" className="add-button" disabled={!newName.trim() || players.length >= 12}><Plus size={16} /> Add</button>
                </form>
                <div className="player-list">
                  {players.map((player, index) => (
                    <div className="player-row" key={player.id}>
                      <span className="player-avatar">{player.name.slice(0, 1).toUpperCase()}</span>
                      <span className="player-name">{player.name}</span>
                      <div className="player-controls">
                        <button className="tiny-button" onClick={() => movePlayer(index, -1)} disabled={index === 0} aria-label={`Move ${player.name} up`}><ArrowUp size={14} /></button>
                        <button className="tiny-button" onClick={() => movePlayer(index, 1)} disabled={index === players.length - 1} aria-label={`Move ${player.name} down`}><ArrowDown size={14} /></button>
                        <button className="tiny-button remove-player" onClick={() => removePlayer(player.id)} aria-label={`Remove ${player.name}`}><X size={15} /></button>
                      </div>
                    </div>
                  ))}
                  {players.length === 0 && <p className="empty-hint">Add at least 3 players to get started.</p>}
                </div>
                {players.length >= 3 && <button className="shuffle-link" onClick={() => setPlayers(shuffled(players))}><Shuffle size={14} /> Shuffle turn order</button>}
              </div>

              <div className="panel settings-panel">
                <div className="section-title"><span className="step-number">02</span><div><h2>Game settings</h2><p>Make this round your own.</p></div></div>
                <div className="setting-block">
                  <div className="setting-label"><strong>Number of imposters</strong><span>Keep it a secret</span></div>
                  <div className="choice-row">
                    {[1, 2].map((count) => (
                      <button key={count} className={`choice-button ${imposterCount === count ? 'selected' : ''}`} disabled={count > maxImposters} onClick={() => setImposterCount(count)}>
                        {count} {count === 1 ? 'Imposter' : 'Imposters'}{count > maxImposters && <span className="choice-note">need {count * 2 + 1}+ players</span>}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-block">
                  <div className="setting-label"><strong>Word category</strong><span>{selectedCategories.length === 0 ? 'Mix All selected' : `${selectedCategories.length} selected`}</span></div>
                  <div className="category-grid">
                    <button className={`category-chip mix-chip ${selectedCategories.length === 0 && !customMode ? 'active' : ''}`} onClick={() => { setSelectedCategories([]); setCustomMode(false) }}><Sparkles size={14} /> Mix All</button>
                    {categories.map((category) => (
                      <button key={category.id} className={`category-chip ${selectedCategories.includes(category.id) && !customMode ? 'active' : ''}`} onClick={() => { setCustomMode(false); setSelectedCategories((current) => current.includes(category.id) ? current.filter((id) => id !== category.id) : [...current, category.id]) }}>
                        {category.name}
                      </button>
                    ))}
                    <button className={`category-chip custom-chip ${customMode ? 'active' : ''}`} onClick={() => setCustomMode(true)}>+ Custom word</button>
                  </div>
                  {customMode && <input className="custom-word-input" value={customWord} onChange={(event) => setCustomWord(event.target.value)} maxLength={40} placeholder="Type a secret word" aria-label="Custom secret word" />}
                </div>

                <div className="toggle-list">
                  <button className="toggle-row" onClick={() => setCategoryHint((value) => !value)} aria-pressed={categoryHint}>
                    <span className="toggle-icon hint-icon"><Info size={16} /></span><span className="toggle-copy"><strong>Imposter category hint</strong><small>{categoryHint ? 'They’ll know the category, not the word' : 'Hard mode — no hints at all'}</small></span><span className={`switch ${categoryHint ? 'on' : ''}`}><span /></span>
                  </button>
                  <button className="toggle-row" onClick={() => setLastChance((value) => !value)} aria-pressed={lastChance}>
                    <span className="toggle-icon chance-icon"><Sparkles size={16} /></span><span className="toggle-copy"><strong>Imposter last chance</strong><small>One guess to steal the win if caught</small></span><span className={`switch ${lastChance ? 'on' : ''}`}><span /></span>
                  </button>
                </div>
              </div>

              <button className="start-button" disabled={players.length < 3 || (customMode && !customWord.trim())} onClick={() => startGame()}>
                Start game <ChevronRight size={18} />
              </button>
              {players.length < 3 && <p className="validation-note">You need at least 3 players to start.</p>}
            </section>

            <aside className="setup-aside">
              <div className="aside-card how-card">
                <div className="aside-sparkle"><Sparkles size={18} /></div>
                <span className="aside-kicker">HOW TO PLAY</span>
                <h3>Can you spot<br />the imposter?</h3>
                <ol className="how-list">
                  <li><span>1</span><p>Pass the phone. Everyone peeks at their secret role.</p></li>
                  <li><span>2</span><p>Take turns giving a one-word clue. Don’t make it too obvious.</p></li>
                  <li><span>3</span><p>Discuss, vote, and catch the player who’s bluffing.</p></li>
                </ol>
              </div>
              <div className="rounds-card"><span className="rounds-icon"><Clock3 size={16} /></span><span><strong>Two rounds to find them.</strong><small>Imposters win if they make it to the end.</small></span></div>
              <div className="privacy-note"><EyeOff size={15} /><span>Keep the screen angled away. No peeking!</span></div>
            </aside>
          </div>
        )}

        {screen === 'reveal' && game && currentPlayer && (
          <section className="game-stage reveal-stage">
            <div className="stage-progress"><span>YOUR ROLE</span><span>{game.revealIndex + 1} OF {game.alive.length}</span></div>
            <div className="pass-card">
              <span className="pass-icon"><ChevronRight size={22} /></span>
              <p>Pass the phone to</p>
              <h1>{currentPlayer.name}</h1>
              <p className="pass-subtitle">Make sure everyone else is looking away.</p>
            </div>
            <RevealCard
              key={`${game.revealIndex}-${currentPlayer.id}`}
              isImposter={game.roles[currentPlayer.id] === 'imposter'}
              word={game.word}
              category={game.category}
              showHint={categoryHint}
              onDone={closeReveal}
              nextName={game.alive[game.revealIndex + 1] ? activeNames.get(game.alive[game.revealIndex + 1]) : undefined}
              sound={playTone}
            />
            <div className="privacy-note centered"><EyeOff size={15} /><span>Your role stays on this phone only.</span></div>
          </section>
        )}

        {screen === 'clues' && game && (
          <section className="game-stage clues-stage">
            <div className="stage-heading">
              <span className="eyebrow"><span className="eyebrow-dot" /> ROUND {game.round} OF 2</span>
              <h1>Clue <span>it in.</span></h1>
              <p>Say one word that connects to yours. Keep it subtle.</p>
            </div>
            <div className="round-card">
              <div className="round-card-top"><span><span className="live-dot" /> SPEAKING ORDER</span><span>{game.clueOrder.length} PLAYERS</span></div>
              <div className="speaking-list">
                {game.clueOrder.map((id, index) => (
                  <div className={`speaker-row ${index === 0 ? 'first-speaker' : ''}`} key={id}>
                    <span className="speaker-number">{String(index + 1).padStart(2, '0')}</span>
                    <span className="speaker-avatar">{(activeNames.get(id) ?? '?').slice(0, 1).toUpperCase()}</span>
                    <span className="speaker-name">{activeNames.get(id)}</span>
                    {index === 0 && <span className="first-badge">GO FIRST</span>}
                  </div>
                ))}
              </div>
            </div>
            <div className="timer-card">
              <div className="timer-title"><span><Clock3 size={15} /> DISCUSSION TIMER</span><span className="timer-value">{timerLength === 0 ? '∞' : displayTime}</span></div>
              <div className="timer-controls">
                {([[60, '60s'], [90, '90s'], [120, '2m'], [0, '∞']] as [RoundLength, string][]).map(([length, label]) => <button key={label} className={timerLength === length ? 'active' : ''} onClick={() => changeTimerLength(length)}>{label}</button>)}
                {timerLength !== 0 && <button className="timer-action" onClick={() => setTimerRunning((running) => !running)}>{timerRunning ? 'Pause' : 'Resume'}</button>}
                {timerLength !== 0 && <button className="timer-action reset-action" onClick={() => { setSecondsLeft(timerLength); setTimerRunning(false) }}><RotateCcw size={13} /> Reset</button>}
              </div>
            </div>
            <button className="start-button" onClick={beginVote}>Proceed to vote <ChevronRight size={18} /></button>
          </section>
        )}

        {screen === 'vote' && game && (
          <section className="game-stage vote-stage">
            <div className="stage-heading">
              <span className="eyebrow"><span className="eyebrow-dot" /> ROUND {game.round} — THE VOTE</span>
              <h1>Who’s <span>bluffing?</span></h1>
              <p>{game.tiebreak ? 'It’s a tie. Vote again between the tied players.' : 'Talk it out, then choose who you think is the imposter.'}</p>
            </div>
            {!game.tiebreak && <div className="vote-style-toggle">
              <button className={game.voteStyle === 'group' ? 'active' : ''} onClick={() => { setVoteStyle('group'); setGame({ ...game, voteStyle: 'group', ballots: {} }) }}>Group vote</button>
              <button className={game.voteStyle === 'secret' ? 'active' : ''} onClick={() => { setVoteStyle('secret'); setGame({ ...game, voteStyle: 'secret', ballots: {} }) }}>Secret ballot</button>
            </div>}
            {game.voteStyle === 'group' && !game.tiebreak ? (
              <div className="round-card vote-card">
                <div className="round-card-top"><span><span className="live-dot" /> THE GROUP VOTE</span><span>POINT &amp; TAP</span></div>
                <p className="vote-instruction">Count down together, point at your suspect, then tap their name.</p>
                <div className="suspect-grid">
                  {game.alive.map((id) => <button key={id} className="suspect-button" onClick={() => chooseGroupVote(id)}><span className="suspect-avatar">{(activeNames.get(id) ?? '?').slice(0, 1).toUpperCase()}</span><span>{activeNames.get(id)}</span><ChevronRight size={16} /></button>)}
                </div>
              </div>
            ) : game.voteStyle === 'group' ? (
              <div className="round-card vote-card">
                <div className="round-card-top"><span><span className="live-dot" /> REVOTE — TIED PLAYERS</span><span>POINT &amp; TAP</span></div>
                <div className="suspect-grid">{game.candidates.map((id) => <button key={id} className="suspect-button" onClick={() => chooseGroupVote(id)}><span className="suspect-avatar">{(activeNames.get(id) ?? '?').slice(0, 1).toUpperCase()}</span><span>{activeNames.get(id)}</span><ChevronRight size={16} /></button>)}</div>
              </div>
            ) : (
              <div className="round-card secret-card">
                {currentVoter ? (
                  <>
                    <div className="ballot-lock"><EyeOff size={19} /></div>
                    <span className="ballot-step">PRIVATE BALLOT {Object.keys(game.ballots).length + 1} OF {game.alive.length}</span>
                    <h2>Pass to <span>{activeNames.get(currentVoter)}</span></h2>
                    <p>Only this player should choose. Their vote stays secret.</p>
                    <div className="suspect-grid">
                      {game.candidates.filter((id) => id !== currentVoter).map((id) => <button key={id} className={`suspect-button ${selectedSuspect === id ? 'chosen' : ''}`} onClick={() => setSelectedSuspect(id)}><span className="suspect-avatar">{(activeNames.get(id) ?? '?').slice(0, 1).toUpperCase()}</span><span>{activeNames.get(id)}</span>{selectedSuspect === id && <Check size={16} />}</button>)}
                    </div>
                    <button className="start-button ballot-submit" disabled={!selectedSuspect} onClick={() => submitBallot(currentVoter)}>Submit &amp; hide vote <ChevronRight size={18} /></button>
                  </>
                ) : (
                  <div className="ballot-done"><Check size={30} /><h2>All votes are in</h2><p>Counting the ballots…</p></div>
                )}
              </div>
            )}
            {game.voteStyle === 'secret' && <p className="privacy-note centered"><EyeOff size={15} /><span>Votes are hidden until everyone has voted.</span></p>}
          </section>
        )}

        {screen === 'guess' && game && game.caughtId && (
          <section className="game-stage guess-stage">
            <div className="guess-alert"><span className="guess-star"><Sparkles size={19} /></span><span>LAST CHANCE</span></div>
            <h1>One last <span>guess.</span></h1>
            <p className="guess-intro">The crew caught <strong>{activeNames.get(game.caughtId)}</strong> — but the imposter can still steal the win by naming the secret word.</p>
            <div className="guess-lock"><EyeOff size={18} /><span>Pass the phone to {activeNames.get(game.caughtId)}. Keep the word hidden.</span></div>
            <label className="guess-label" htmlFor="imposter-guess">What’s the secret word?</label>
            <form className="guess-form" onSubmit={(event) => { event.preventDefault(); submitGuess() }}>
              <input id="imposter-guess" autoComplete="off" value={guess} onChange={(event) => { setGuess(event.target.value); setGuessError('') }} placeholder="Type your guess…" />
              <button type="submit" className="start-button">Reveal <ChevronRight size={18} /></button>
            </form>
            {guessError && <p className="validation-note error-note">{guessError}</p>}
          </section>
        )}

        {screen === 'result' && game && game.winner && (
          <section className="game-stage result-stage">
            <div className={`result-icon ${game.winner}`}><Crown size={25} /></div>
            <span className={`result-kicker ${game.winner}`}>{game.winner === 'crew' ? 'THE CREW WINS' : 'THE IMPOSTER WINS'}</span>
            <h1>{game.winner === 'crew' ? 'Case closed.' : 'Well played.'}</h1>
            <p className="result-reason">{game.winReason}</p>
            <div className="secret-word-card">
              <span>THE SECRET WORD</span>
              <strong>{game.word}</strong>
              <small>{game.category}</small>
            </div>
            <div className="revealed-imposters">
              <span>THE IMPOSTER{game.imposters.length > 1 ? 'S' : ''}</span>
              <div className="imposter-list">{game.imposters.map((id) => <span className="imposter-name" key={id}><span>{(activeNames.get(id) ?? '?').slice(0, 1).toUpperCase()}</span>{activeNames.get(id)}</span>)}</div>
            </div>
            <button className="start-button play-again" onClick={() => startGame(true)}><RotateCcw size={17} /> Play again · same players</button>
            <button className="text-button" onClick={() => { setScreen('setup'); setGame(null) }}><ChevronLeft size={15} /> Back to setup</button>
          </section>
        )}
      </main>
      <footer className="app-footer"><span>IMPOSTER WHO?</span><span>MADE FOR GAME NIGHT <span className="footer-star">✳</span></span></footer>
      {installHelpOpen && (
        <div className="install-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setInstallHelpOpen(false) }}>
          <section className="install-modal" role="dialog" aria-modal="true" aria-labelledby="install-title">
            <button className="icon-button install-close" onClick={() => setInstallHelpOpen(false)} aria-label="Close install instructions"><X size={17} /></button>
            <span className="install-modal-icon"><Download size={19} /></span>
            <p className="install-kicker">TAKE THE GAME WITH YOU</p>
            <h2 id="install-title">Install Imposter Who?</h2>
            <p className="install-description">Add it to your home screen for a full-screen app experience. Installation is available when the site is served over HTTPS.</p>
            {installError && <p className="install-error">{installError}</p>}
            <div className="install-instructions">
              <p><strong>iPhone or iPad</strong><span>Open in Safari, tap Share, then “Add to Home Screen”.</span></p>
              <p><strong>Android</strong><span>In Chrome, tap ⋮, then “Install app” or “Add to Home screen”.</span></p>
              <p><strong>Desktop</strong><span>In Chrome or Edge, use the install icon in the address bar or the browser menu.</span></p>
            </div>
            <button className="start-button install-done" onClick={() => setInstallHelpOpen(false)}>Got it</button>
          </section>
        </div>
      )}
    </div>
  )
}

function RevealCard({
  isImposter,
  word,
  category,
  showHint,
  onDone,
  nextName,
  sound,
}: {
  isImposter: boolean
  word: string
  category: string
  showHint: boolean
  onDone: () => void
  nextName?: string
  sound: (frequency?: number) => void
}) {
  const [revealed, setRevealed] = useState(false)

  return (
    <div className="reveal-container">
      {!revealed ? (
        <button className={`reveal-card reveal-cover ${isImposter ? 'imposter-cover' : ''}`} onClick={() => { setRevealed(true); sound(520) }}>
          <span className="reveal-eye"><Eye size={22} /></span>
          <strong>Tap to reveal</strong>
          <small>Make sure it’s private first</small>
          <span className="reveal-card-footer">YOUR ROLE IS HIDDEN <span>↗</span></span>
        </button>
      ) : (
        <div className={`reveal-card role-card ${isImposter ? 'imposter-role' : 'crew-role'}`}>
          <span className="role-label">{isImposter ? 'YOUR SECRET ROLE' : 'YOUR SECRET WORD'}</span>
          {isImposter ? <><div className="imposter-stamp"><EyeOff size={21} /></div><strong className="imposter-title">YOU ARE<br />THE IMPOSTER</strong>{showHint && <span className="category-hint">CATEGORY: {category.toUpperCase()}</span>}</> : <><span className="crew-check"><Check size={18} /></span><strong className="secret-word">{word}</strong><span className="crew-category">{category}</span></>}
          <button className="hide-pass-button" onClick={onDone}><EyeOff size={15} /> Got it, hide &amp; pass {nextName && <span>→ {nextName}</span>}{!nextName && <span>→ Clues</span>}</button>
        </div>
      )}
    </div>
  )
}

export default App
