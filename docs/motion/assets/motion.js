/*
 * Timeline for the Wortschatz how-to motion graphic.
 *
 * Every animation is created up front, paused, and positioned by `seek()` so
 * the piece can be recorded in real time, scrubbed, or rendered as a poster.
 * Elements that move more than once use a single full-length animation with
 * keyframe offsets, because two paused animations on the same property would
 * otherwise fight over the element.
 */

const DURATION = 50
const EASE = 'cubic-bezier(.22,1,.36,1)'
const EASE_IN = 'cubic-bezier(.4,0,1,1)'

const stage = document.getElementById('stage')
const screens = [...document.querySelectorAll('.screen')]
const anims = []
const ripples = []
const cues = []
let startedAt = null
let frame = null

if (new URLSearchParams(location.search).has('record')) {
  document.body.classList.add('recording')
}

function anim(el, frames, { start = 0, duration = DURATION, easing = EASE } = {}) {
  // Durations are written in seconds for the timeline; the Web Animations API
  // wants milliseconds.
  const animation = el.animate(frames, { duration: duration * 1000, easing, fill: 'both' })
  animation.pause()
  animation.currentTime = 0
  anims.push({ animation, start, duration })
  return animation
}

/** Full-length animation with absolute scene times expressed as percentages. */
function span(el, beats, duration = DURATION) {
  const frames = beats.map(([time, props, easing = EASE]) => ({
    offset: Math.min(1, Math.max(0, time / duration)),
    easing,
    ...props,
  }))
  return anim(el, frames, { duration, easing: 'linear' })
}

function fadeUp(el, start, duration = 0.6, distance = 18) {
  return anim(
    el,
    [
      { opacity: 0, transform: `translateY(${distance}px)` },
      { opacity: 1, transform: 'translateY(0)' },
    ],
    { start, duration },
  )
}

/** Deterministic text/state swap; runs on every seek so scrubbing is exact. */
function cue(at, apply) {
  cues.push({ at, apply })
}

function ripple(start, x, y) {
  const dot = document.createElement('span')
  dot.className = 'ripple'
  dot.style.left = `${x}px`
  dot.style.top = `${y}px`
  document.getElementById('screen').appendChild(dot)
  const animation = dot.animate(
    [
      { opacity: 0.95, transform: 'scale(.35)' },
      { opacity: 0, transform: 'scale(3.4)' },
    ],
    { duration: 700, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' },
  )
  animation.pause()
  animation.currentTime = 0
  ripples.push({ animation, start })
}

function seek(seconds) {
  const t = Math.max(0, Math.min(DURATION, seconds))
  for (const { animation, start, duration } of anims) {
    const local = Math.max(0, Math.min(duration, t - start))
    animation.currentTime = local * 1000
  }
  for (const { animation, start } of ripples) {
    // Before its tap time a ripple must not exist yet, so park it on the
    // invisible end frame rather than the visible first frame at time 0.
    const local = t < start ? 0.7 : Math.max(0, Math.min(0.7, t - start))
    animation.currentTime = local * 1000
  }
  for (const { at, apply } of cues) apply(t >= at)
}

function play() {
  cancelAnimationFrame(frame)
  startedAt = performance.now()
  const tick = (now) => {
    const t = (now - startedAt) / 1000
    seek(t)
    if (t < DURATION) frame = requestAnimationFrame(tick)
    else window.__motionDone = true
  }
  frame = requestAnimationFrame(tick)
}

/* ---------------------------------------------------------------- intro */
const intro = document.getElementById('intro')
const introMark = document.getElementById('introMark')
const introWord = document.querySelector('.intro-word')
const introTag = document.querySelector('.intro-tag')
const introDots = document.querySelector('.intro-dots-row')

document.querySelectorAll('.intro-book path').forEach((path, index) => {
  anim(
    path,
    [
      { strokeDashoffset: 120 },
      { strokeDashoffset: 0 },
    ],
    { start: 0.55 + index * 0.12, duration: 0.85, easing: 'cubic-bezier(.65,0,.35,1)' },
  )
})

anim(
  introMark,
  [
    { opacity: 0, transform: 'scale(.55) rotate(-9deg)' },
    { opacity: 1, transform: 'scale(1) rotate(0deg)' },
  ],
  { start: 0.15, duration: 1.05, easing: 'cubic-bezier(.34,1.56,.64,1)' },
)

document.querySelectorAll('.intro-dots circle').forEach((dot, index) => {
  anim(
    dot,
    [
      { opacity: 0, transform: 'scale(0)' },
      { opacity: 1, transform: 'scale(1)' },
    ],
    { start: 1.35 + index * 0.09, duration: 0.45, easing: 'cubic-bezier(.34,1.56,.64,1)' },
  )
})

anim(introWord, [
  { opacity: 0, transform: 'translateY(26px)', letterSpacing: '.08em' },
  { opacity: 1, transform: 'translateY(0)', letterSpacing: '-.045em' },
], { start: 1.65, duration: 0.8 })

fadeUp(introTag, 2.05, 0.7, 12)
anim(
  introDots,
  [
    { opacity: 0, transform: 'scale(.7)' },
    { opacity: 1, transform: 'scale(1)' },
  ],
  { start: 2.35, duration: 0.5 },
)

anim(
  intro,
  [
    { offset: 0, opacity: 1, transform: 'scale(1)' },
    { offset: 0.92, opacity: 1, transform: 'scale(1)' },
    { offset: 1, opacity: 0, transform: 'scale(.965)' },
  ],
  { start: 0, duration: 3.7, easing: 'linear' },
)

/* ---------------------------------------------------------------- brand */
const brand = document.getElementById('brand')
span(brand, [
  [0, { opacity: 0, transform: 'translateY(-8px)' }],
  [3.55, { opacity: 0, transform: 'translateY(-8px)' }],
  [4.1, { opacity: 1, transform: 'translateY(0)' }],
  [44.0, { opacity: 1, transform: 'translateY(0)' }],
  [44.35, { opacity: 0, transform: 'translateY(-6px)', easing: EASE_IN }],
  [50, { opacity: 0, transform: 'translateY(-6px)' }],
])

/* ---------------------------------------------------------------- phone */
const phoneWrap = document.getElementById('phone')
const phone = phoneWrap.querySelector('.phone')
span(phoneWrap, [
  [0, { opacity: 0, transform: 'translateY(160px) scale(.93)' }],
  [3.6, { opacity: 0, transform: 'translateY(160px) scale(.93)' }],
  [4.5, { opacity: 1, transform: 'translateY(0) scale(1)' }],
  [43.95, { opacity: 1, transform: 'translateY(0) scale(1)' }],
  [44.65, { opacity: 0, transform: 'translateY(28px) scale(.86)', easing: EASE_IN }],
  [50, { opacity: 0, transform: 'translateY(28px) scale(.86)' }],
])
span(phone, [
  [0, { transform: 'translateY(0)' }],
  [5, { transform: 'translateY(-3px)' }],
  [14, { transform: 'translateY(2px)' }],
  [23, { transform: 'translateY(-4px)' }],
  [32, { transform: 'translateY(1px)' }],
  [41, { transform: 'translateY(-2px)' }],
  [44, { transform: 'translateY(0)' }],
  [50, { transform: 'translateY(0)' }],
])

/* --------------------------------------------------------------- screens */
const sceneStart = { 1: 4.6, 2: 12.0, 3: 18.0, 4: 26.0, 5: 32.0, 6: 38.0 }
screens.forEach((screen, index) => {
  if (index === 0) return
  screen.style.visibility = 'visible'
  anim(
    screen,
    [
      { opacity: 0, transform: 'translateY(22px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ],
    { start: sceneStart[index + 1], duration: 0.55 },
  )
})

/* ----------------------------------------------------------- ghost digits */
const ghosts = [...document.querySelectorAll('.ghost span')]
const ghostWindows = [
  [4.8, 11.5],
  [12.2, 17.3],
  [18.2, 25.3],
  [26.2, 31.3],
  [32.2, 37.3],
  [38.2, 43.3],
]
ghosts.forEach((ghost, index) => {
  const [from, to] = ghostWindows[index]
  span(ghost, [
    [0, { opacity: 0 }],
    [from, { opacity: 0 }],
    [from + 0.55, { opacity: 0.55 }],
    [to - 0.4, { opacity: 0.55 }],
    [to, { opacity: 0 }],
    [50, { opacity: 0 }],
  ])
})

/* --------------------------------------------------------------- captions */
const captions = [...document.querySelectorAll('.caption')]
const captionWindows = [
  [4.9, 11.2],
  [12.3, 17.2],
  [18.3, 25.2],
  [26.3, 31.2],
  [32.3, 37.2],
  [38.3, 43.2],
]
captions.forEach((caption, index) => {
  const [from, to] = captionWindows[index]
  span(caption, [
    [0, { opacity: 0, transform: 'translateY(14px)' }],
    [from, { opacity: 0, transform: 'translateY(14px)' }],
    [from + 0.55, { opacity: 1, transform: 'translateY(0)' }],
    [to - 0.4, { opacity: 1, transform: 'translateY(0)' }],
    [to, { opacity: 0, transform: 'translateY(-8px)', easing: EASE_IN }],
    [50, { opacity: 0, transform: 'translateY(-8px)' }],
  ])
})

/* ---------------------------------------------------------- 1 · library */
const scrim = document.getElementById('editorScrim')
const editor = document.getElementById('editor')
const addAi = document.getElementById('addAi')
const saveWord = document.getElementById('saveWord')
const newCard = document.getElementById('newCard')

span(scrim, [
  [0, { opacity: 0 }],
  [6.25, { opacity: 0 }],
  [6.85, { opacity: 1 }],
  [10.5, { opacity: 1 }],
  [10.95, { opacity: 0 }],
  [50, { opacity: 0 }],
])

span(editor, [
  [0, { transform: 'translateY(105%)' }],
  [6.3, { transform: 'translateY(105%)' }],
  [6.95, { transform: 'translateY(0)' }],
  [10.5, { transform: 'translateY(0)' }],
  [11.05, { transform: 'translateY(105%)', easing: EASE_IN }],
  [50, { transform: 'translateY(105%)' }],
])

anim(
  addAi,
  [
    { transform: 'scale(1)' },
    { transform: 'scale(.965)' },
    { transform: 'scale(1)' },
  ],
  { start: 5.65, duration: 0.35 },
)
ripple(5.75, 195, 136)

const typedLemma = document.getElementById('typeLemma')
const typedFa = document.getElementById('typeFa')
const typedDe = document.getElementById('typeDe')
const type = (el, start, duration, direction = 'ltr') => {
  const hidden = direction === 'rtl' ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)'
  const shown = 'inset(0 0 0 0)'
  anim(el, [{ clipPath: hidden }, { clipPath: shown }], {
    start,
    duration,
    easing: 'steps(9, end)',
  })
}
type(typedLemma, 7.0, 0.75)
type(typedFa, 7.95, 0.9, 'rtl')
type(typedDe, 9.05, 0.9)

anim(
  saveWord,
  [
    { transform: 'scale(1)' },
    { transform: 'scale(.975)' },
    { transform: 'scale(1)' },
  ],
  { start: 10.3, duration: 0.3 },
)
ripple(10.4, 195, 797)

span(newCard, [
  [0, { opacity: 0, transform: 'translateY(-12px) scale(.985)' }],
  [11.0, { opacity: 0, transform: 'translateY(-12px) scale(.985)' }],
  [11.35, { opacity: 1, transform: 'translateY(0) scale(1)' }],
  [11.45, { opacity: 1, transform: 'translateY(0) scale(1)' }],
  [11.8, { opacity: 1, transform: 'translateY(0) scale(1)' }],
  [50, { opacity: 1, transform: 'translateY(0) scale(1)' }],
])

/* ------------------------------------------------------- 2 · categories */
const dragChip = document.getElementById('dragChip')
const alltag = document.querySelector('.cat-green')
const catSummary = document.getElementById('catSummary')
const unsorted = document.getElementById('unsorted')
const alltagCount = document.getElementById('alltagCount')
const summaryCount = document.getElementById('summaryCount')
const summaryPercent = document.querySelector('.summary-ring > span')
const unsortedCount = document.getElementById('unsortedCount')
const unsortedMore = document.getElementById('unsortedMore')
const ringFill = document.getElementById('ringFill')
const summaryBar = document.getElementById('summaryBar')

span(dragChip, [
  [0, { opacity: 0, transform: 'translate(0, 90px) rotate(-9deg) scale(.9)' }],
  [12.75, { opacity: 0, transform: 'translate(0, 90px) rotate(-9deg) scale(.9)' }],
  [13.3, { opacity: 1, transform: 'translate(0, 0) rotate(-5deg) scale(1)' }],
  [14.05, { opacity: 1, transform: 'translate(0, 0) rotate(-5deg) scale(1)' }],
  [15.1, { opacity: 1, transform: 'translate(119px, -558px) rotate(2deg) scale(.92)' }],
  [15.35, { opacity: 1, transform: 'translate(119px, -558px) rotate(2deg) scale(.98)' }],
  [15.65, { opacity: 0, transform: 'translate(119px, -558px) rotate(2deg) scale(.82)' }],
  [50, { opacity: 0, transform: 'translate(119px, -558px) rotate(2deg) scale(.82)' }],
])
ripple(15.15, 340, 144)

anim(
  alltag,
  [
    { boxShadow: '0 8px 22px -18px rgba(24, 26, 35, .4)' },
    { boxShadow: '0 0 0 2px rgba(47,158,125,.45), 0 18px 34px -18px rgba(47,158,125,.5)' },
    { boxShadow: '0 8px 22px -18px rgba(24, 26, 35, .4)' },
  ],
  { start: 15.05, duration: 0.9 },
)

anim(
  alltagCount,
  [
    { transform: 'scale(1)' },
    { transform: 'scale(1.28)' },
    { transform: 'scale(1)' },
  ],
  { start: 15.4, duration: 0.42 },
)

document.querySelectorAll('.screen-categories .cat-card').forEach((card, index) => {
  fadeUp(card, 12.35 + index * 0.1, 0.5, 16)
})
fadeUp(catSummary, 13.15, 0.55, 16)
fadeUp(unsorted, 13.55, 0.55, 14)

span(ringFill, [
  [0, { strokeDashoffset: 113.1 }],
  [13.5, { strokeDashoffset: 113.1 }],
  [14.3, { strokeDashoffset: 10.2 }],
  [15.5, { strokeDashoffset: 10.2 }],
  [16.0, { strokeDashoffset: 9.05 }],
  [50, { strokeDashoffset: 9.05 }],
])

span(summaryBar, [
  [0, { width: '91%' }],
  [15.5, { width: '91%' }],
  [16.0, { width: '92%' }],
  [50, { width: '92%' }],
])

cue(15.5, (done) => {
  alltagCount.textContent = done ? '65' : '64'
  summaryCount.textContent = done ? '122' : '121'
  summaryPercent.textContent = done ? '92%' : '91%'
  unsortedCount.textContent = done ? '11' : '12'
  unsortedMore.textContent = done ? '+9' : '+10'
})

/* ------------------------------------------------------------- 3 · learn */
const flashcard = document.getElementById('flashcard')
const flashInner = flashcard.querySelector('.flash-inner')
const knowBtn = document.getElementById('knowBtn')
const quiz = document.getElementById('quiz')
const quizScrim = document.getElementById('quizScrim')
const learnBar = document.getElementById('learnBar')
const optDie = document.getElementById('optDie')
const optDer = document.getElementById('optDer')
const optDas = document.getElementById('optDas')
const quizHint = document.getElementById('quizHint')

span(flashcard, [
  [0, { opacity: 0, transform: 'translateY(30px) scale(.96)' }],
  [18.45, { opacity: 0, transform: 'translateY(30px) scale(.96)' }],
  [19.1, { opacity: 1, transform: 'translateY(0) scale(1)' }],
  [21.4, { opacity: 1, transform: 'translateY(0) scale(1)' }],
  [21.9, { opacity: 1, transform: 'translateY(-4px) scale(.985)' }],
  [50, { opacity: 1, transform: 'translateY(-4px) scale(.985)' }],
])

anim(
  flashInner,
  [
    { transform: 'rotateY(0deg)' },
    { transform: 'rotateY(180deg)' },
  ],
  { start: 19.85, duration: 0.85, easing: 'cubic-bezier(.4,0,.2,1)' },
)
ripple(19.8, 195, 300)

anim(
  knowBtn,
  [
    { transform: 'scale(1)' },
    { transform: 'scale(.97)' },
    { transform: 'scale(1)' },
  ],
  { start: 21.25, duration: 0.3 },
)

span(quizScrim, [
  [0, { opacity: 0 }],
  [21.9, { opacity: 0 }],
  [22.45, { opacity: 1 }],
  [50, { opacity: 1 }],
])

span(quiz, [
  [0, { opacity: 0, transform: 'translateY(130%)' }],
  [21.95, { opacity: 1, transform: 'translateY(130%)' }],
  [22.65, { opacity: 1, transform: 'translateY(0)' }],
  [50, { opacity: 1, transform: 'translateY(0)' }],
])

span(learnBar, [
  [0, { width: '10%' }],
  [21.7, { width: '10%' }],
  [22.1, { width: '14%' }],
  [50, { width: '14%' }],
])

anim(
  optDie,
  [
    { backgroundColor: '#faf8f3', color: '#1b1f2a', borderColor: '#e6e1d7' },
    { backgroundColor: '#e4f4ec', color: '#257455', borderColor: '#bfe3d4' },
  ],
  { start: 23.35, duration: 0.35 },
)
anim(
  optDer,
  [
    { opacity: 1 },
    { opacity: 0.45 },
  ],
  { start: 23.35, duration: 0.35 },
)
anim(
  optDas,
  [
    { opacity: 1 },
    { opacity: 0.45 },
  ],
  { start: 23.35, duration: 0.35 },
)
anim(
  quizHint,
  [
    { color: '#646a7b', opacity: 0.65 },
    { color: '#257455', opacity: 1 },
  ],
  { start: 23.4, duration: 0.35 },
)
ripple(23.25, 195, 742)

/* -------------------------------------------------------------- 4 · read */
const readerMark = document.getElementById('readerMark')
const translateSheet = document.getElementById('translateSheet')
const readerSentence = document.getElementById('readerSentence')

span(readerMark, [
  [0, { backgroundSize: '0% 88%' }],
  [26.9, { backgroundSize: '0% 88%' }],
  [27.75, { backgroundSize: '100% 88%' }],
  [50, { backgroundSize: '100% 88%' }],
])

anim(
  readerSentence,
  [
    { transform: 'translateX(0)' },
    { transform: 'translateX(2px)' },
    { transform: 'translateX(0)' },
  ],
  { start: 26.85, duration: 0.4 },
)
ripple(26.95, 190, 244)

span(translateSheet, [
  [0, { transform: 'translateY(105%)' }],
  [27.9, { transform: 'translateY(105%)' }],
  [28.55, { transform: 'translateY(0)' }],
  [50, { transform: 'translateY(0)' }],
])

/* ------------------------------------------------------------- 5 · watch */
const videoProgress = document.getElementById('videoProgress')
const playBtn = document.getElementById('playBtn')
const subDe = document.querySelector('.subtitle p:not(.sub-fa)')
const subFa = document.querySelector('.sub-fa')

span(videoProgress, [
  [0, { width: '0%' }],
  [32.5, { width: '0%' }],
  [37.5, { width: '31%' }],
  [50, { width: '31%' }],
])

anim(
  playBtn,
  [
    { opacity: 1, transform: 'scale(1)' },
    { opacity: 0, transform: 'scale(1.35)' },
  ],
  { start: 32.95, duration: 0.55 },
)
ripple(32.85, 195, 246)

anim(subDe, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], {
  start: 33.15,
  duration: 0.45,
})
anim(subFa, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], {
  start: 33.75,
  duration: 0.45,
})

const videoVocab = document.getElementById('videoVocab')
fadeUp(videoVocab, 33.25, 0.5, 12)

/* ------------------------------------------------------------ 6 · check */
const corrected = [...document.querySelectorAll('.check-corrected b')]
const checkNote = document.getElementById('checkNote')
const gradeCard = document.getElementById('gradeCard')
const speakCard = document.getElementById('speakCard')
const focusCard = document.getElementById('focusCard')
const historyCard = document.getElementById('historyCard')

corrected.forEach((word, index) => {
  anim(
    word,
    [
      { opacity: 0, transform: 'translateY(4px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ],
    { start: 39.0 + index * 0.16, duration: 0.4 },
  )
})

fadeUp(checkNote, 39.75, 0.5, 8)
fadeUp(gradeCard, 40.3, 0.6, 16)
fadeUp(speakCard, 41.15, 0.55, 12)
fadeUp(focusCard, 41.65, 0.55, 14)
fadeUp(historyCard, 42.1, 0.55, 14)

anim(
  speakCard,
  [
    { boxShadow: '0 0 0 0 rgba(217,160,108,0)' },
    { boxShadow: '0 0 0 2px rgba(217,160,108,.35)' },
    { boxShadow: '0 0 0 0 rgba(217,160,108,0)' },
  ],
  { start: 41.8, duration: 1.1 },
)

/* ---------------------------------------------------------------- outro */
const outro = document.getElementById('outro')
const outroMark = document.querySelector('.outro-mark')
const outroWord = document.querySelector('.outro-word')
const outroTag = document.querySelector('.outro-tag')
const outroFeatures = [...document.querySelectorAll('.outro-features span')]
const outroFoot = document.querySelector('.outro-foot')

outro.style.visibility = 'visible'
span(outro, [
  [0, { opacity: 0 }],
  [44.35, { opacity: 0 }],
  [44.7, { opacity: 1 }],
  [50, { opacity: 1 }],
])

anim(outroMark, [
  { opacity: 0, transform: 'scale(.72) translateY(18px)' },
  { opacity: 1, transform: 'scale(1) translateY(0)' },
], { start: 44.55, duration: 0.75, easing: 'cubic-bezier(.34,1.56,.64,1)' })

document.querySelectorAll('.outro-mark path').forEach((path, index) => {
  anim(path, [{ strokeDashoffset: 120 }, { strokeDashoffset: 0 }], {
    start: 44.8 + index * 0.1,
    duration: 0.65,
    easing: 'cubic-bezier(.65,0,.35,1)',
  })
})

anim(outroWord, [
  { opacity: 0, transform: 'translateY(20px)', letterSpacing: '.06em' },
  { opacity: 1, transform: 'translateY(0)', letterSpacing: '-.045em' },
], { start: 44.95, duration: 0.7 })

fadeUp(outroTag, 45.35, 0.6, 10)

outroFeatures.forEach((chip, index) => {
  anim(
    chip,
    [
      { opacity: 0, transform: 'translateY(10px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ],
    { start: 45.75 + index * 0.09, duration: 0.45 },
  )
})

fadeUp(outroFoot, 46.35, 0.55, 8)

/* -------------------------------------------------------------- timeline */
span(document.getElementById('timelineFill'), [
  [0, { transform: 'scaleX(0)' }],
  [50, { transform: 'scaleX(1)' }],
])

/* ------------------------------------------------------------- playback */
window.__motion = {
  duration: DURATION,
  seek,
  play,
  pause: () => cancelAnimationFrame(frame),
  ready: false,
}
window.__motionDone = false

function boot() {
  window.__motion.ready = true
  document.body.classList.add('ready')
  const params = new URLSearchParams(location.search)
  const at = params.get('t')
  if (at !== null && !Number.isNaN(Number(at))) {
    seek(Math.max(0, Math.min(DURATION, Number(at))))
    window.__motionDone = true
  } else {
    play()
  }
}

if (document.fonts?.ready) document.fonts.ready.then(boot)
else window.addEventListener('load', boot)

document.getElementById('replay').addEventListener('click', () => {
  seek(0)
  window.__motionDone = false
  play()
})

document.addEventListener('keydown', (event) => {
  if (event.code === 'Space') {
    event.preventDefault()
    seek(0)
    play()
  }
})

/* Fit the 540×960 stage into the preview window without cropping. */
function fit() {
  const scale = Math.min(window.innerWidth / 540, window.innerHeight / 960)
  stage.style.transform = `scale(${scale})`
}
fit()
window.addEventListener('resize', fit)
