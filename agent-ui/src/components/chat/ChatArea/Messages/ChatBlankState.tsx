'use client'

import { motion, useReducedMotion } from 'framer-motion'
import { useMemo, type CSSProperties } from 'react'

const snowflakes = Array.from({ length: 28 }, (_, index) => ({
  left: `${(index * 37 + 11) % 100}%`,
  delay: `${-((index * 7) % 19)}s`,
  duration: `${12 + ((index * 11) % 15)}s`,
  size: `${2 + ((index * 13) % 4)}px`,
  drift: `${-24 + ((index * 17) % 48)}px`
}))

const gifts = [
  'gift-red',
  'gift-gold',
  'gift-blue',
  'gift-black',
  'gift-red',
  'gift-gold',
  'gift-blue'
]

const ChatBlankState = () => {
  const reduceMotion = useReducedMotion()
  const flakes = useMemo(() => snowflakes, [])

  return (
    <section
      className="winter-welcome relative isolate flex min-h-[min(64dvh,600px)] w-full flex-col items-center overflow-hidden rounded-[24px] text-center font-geist"
      aria-label="Bienvenida navideña"
    >
      <div aria-hidden="true" className="winter-snowfall">
        {flakes.map((flake, index) => (
          <span
            className="winter-snowflake"
            key={index}
            style={
              {
                '--snow-left': flake.left,
                '--snow-delay': flake.delay,
                '--snow-duration': flake.duration,
                '--snow-size': flake.size,
                '--snow-drift': flake.drift
              } as CSSProperties
            }
          />
        ))}
      </div>

      <div aria-hidden="true" className="winter-garland winter-garland-left">
        ✦ ❄︎ ✦ ❄︎ ✦ ❄︎
      </div>
      <div aria-hidden="true" className="winter-garland winter-garland-right">
        ❄︎ ✦ ❄︎ ✦ ❄︎ ✦
      </div>

      <motion.h1
        initial={reduceMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.65, delay: 0.12 }}
        className="winter-welcome-title relative z-10 mt-6 px-4 text-2xl font-semibold tracking-tight lg:mt-12 lg:text-5xl"
      >
        <span className="block text-slate-50">Bienvenido a la cripta</span>
        <span className="winter-gold-title mt-2 block text-lg lg:text-4xl">
          ¿Qué invocamos hoy?
        </span>
      </motion.h1>

      <div aria-hidden="true" className="winter-forest">
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>
      <div aria-hidden="true" className="winter-mist winter-mist-back" />
      <div aria-hidden="true" className="winter-mist winter-mist-front" />

      <div aria-hidden="true" className="winter-scene">
        <motion.div
          className="winter-snowman winter-character"
          animate={
            reduceMotion ? undefined : { y: [0, -2, 0], rotate: [0, -2, 1, 0] }
          }
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
        >
          <span className="winter-snowman-hat">▰</span>
          <span className="winter-snowman-emoji">⛄</span>
          <span className="winter-snowman-eyes">•　•</span>
          <span className="winter-snowman-scarf" />
          <span className="winter-candy-canes">
            <i />
            <i />
          </span>
        </motion.div>

        <motion.div
          className="winter-reindeer winter-reindeer-left winter-character"
          animate={
            reduceMotion ? undefined : { y: [0, -3, 0], rotate: [0, 2, 0] }
          }
          transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          🦌
          <span className="winter-reindeer-nose" />
          <span className="winter-reindeer-eyes">••</span>
        </motion.div>

        <div className="winter-santa winter-character">
          <motion.span
            className="winter-santa-emoji"
            animate={
              reduceMotion ? undefined : { y: [0, -3, 0], scaleY: [1, 1.02, 1] }
            }
            transition={{ duration: 4.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            🎅
          </motion.span>
          <motion.span
            className="winter-santa-wave"
            animate={reduceMotion ? undefined : { rotate: [0, 18, -8, 18, 0] }}
            transition={{
              duration: 1.2,
              repeat: Infinity,
              repeatDelay: 3.8,
              ease: 'easeInOut'
            }}
          >
            👋
          </motion.span>
        </div>

        <motion.div
          className="winter-reindeer winter-reindeer-right winter-character"
          animate={
            reduceMotion ? undefined : { y: [0, -2, 0], rotate: [0, -2, 0] }
          }
          transition={{ duration: 4.8, repeat: Infinity, ease: 'easeInOut' }}
        >
          🦌
          <span className="winter-reindeer-nose" />
          <span className="winter-reindeer-eyes">••</span>
        </motion.div>

        <div className="winter-tree winter-character">
          <span className="winter-tree-star">★</span>
          <span className="winter-tree-emoji">🎄</span>
          <span className="winter-tree-lights winter-tree-lights-one">
            ●　●　●
          </span>
          <span className="winter-tree-lights winter-tree-lights-two">
            　●　●
          </span>
          <span className="winter-tree-lights winter-tree-lights-three">
            ●　●　●
          </span>
        </div>

        <div className="winter-gifts">
          {gifts.map((gift, index) => (
            <span className={`winter-gift ${gift}`} key={`${gift}-${index}`}>
              <span className="winter-gift-bow" />
              <span className="winter-gift-shimmer" />
            </span>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="winter-snow-ground" />
    </section>
  )
}

export default ChatBlankState
