import React from 'react'
export function Flag({ i }) {
  return i ? (
    <svg className="flag" viewBox="0 0 60 40">
      <rect width="60" height="40" fill="#12389a" />
      <path stroke="white" strokeWidth="4" d="M0 0L30 20M30 0L0 20" />
      <path stroke="#ef3340" strokeWidth="1.4" d="M0 0L30 20M30 0L0 20" />
      {['white', '#ef3340'].map((color, j) => (
        <path
          key={color}
          stroke={color}
          strokeWidth={j ? 4 : 7}
          d="M15 0V20M0 10H30"
        />
      ))}
      {[
        [15, 30, 6],
        [44, 8, 3],
        [38, 19, 3],
        [53, 16, 3],
        [45, 32, 3],
        [49, 23, 2],
      ].map(([x, y, r]) => (
        <polygon
          key={x}
          fill="white"
          transform={'translate(' + x + ' ' + y + ')'}
          points={Array.from({ length: 14 }, (_, n) =>
            [
              Math.sin((n * Math.PI) / 7) * r * (n % 2 ? 0.45 : 1),
              -Math.cos((n * Math.PI) / 7) * r * (n % 2 ? 0.45 : 1),
            ].join(','),
          ).join(' ')}
        />
      ))}
    </svg>
  ) : (
    <svg className="flag" viewBox="0 0 60 40">
      <rect width="60" height="40" fill="white" />
      <path stroke="#ff9139" strokeWidth="13.33" d="M0 6.66H60" />
      <path stroke="#079653" strokeWidth="13.33" d="M0 33.33H60" />
      <circle cx="30" cy="20" r="5.8" stroke="navy" fill="none" />
      {Array.from({ length: 12 }, (_, n) => (
        <path
          key={n}
          stroke="navy"
          strokeWidth=".45"
          d="M30 14V26"
          transform={'rotate(' + n * 15 + ' 30 20)'}
        />
      ))}
    </svg>
  )
}
export function Stadium() {
  return (
    <svg
      className="stadium"
      viewBox="0 0 900 300"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="glow">
          <stop stopColor="white" />
          <stop offset=".15" stopColor="#acdeff" stopOpacity=".85" />
          <stop offset="1" stopColor="#2287ff" stopOpacity="0" />
        </radialGradient>
        <pattern id="lights" width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="2.7" fill="white" />
        </pattern>
        <pattern
          id="stands"
          width="137"
          height="33"
          patternUnits="userSpaceOnUse"
        >
          {Array.from({ length: 170 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 83) % 137}
              cy={(i * i) % 31}
              r={(i % 3) * 0.65}
              fill={
                ['#6bb5fa', '#4779b5', 'white', '#76f7df', '#67a7eb'][i % 5]
              }
              opacity={0.2 + (i % 7) * 0.1}
            />
          ))}
        </pattern>
      </defs>
      {[40, 860].map((x, i) => (
        <g
          key={x}
          transform={'translate(' + x + ' 66) rotate(' + (i ? 18 : -18) + ')'}
        >
          <path stroke="#5486bb" strokeWidth="6" d="M0 0V180" />
          <circle r="125" fill="url(#glow)" />
          <rect x="-35" y="-21" width="70" height="42" fill="url(#lights)" />
        </g>
      ))}
      {[0, 39, 78].map((n) => (
        <g key={n} transform={'translate(0 ' + n + ')'}>
          <path
            fill="#153662"
            stroke="#5a9ee3"
            strokeWidth="3"
            d="M-10 130Q450 285 910 130V340H-10Z"
          />
          <path fill="url(#stands)" d="M-10 138Q450 293 910 138V340H-10Z" />
        </g>
      ))}
      <ellipse
        cx="450"
        cy="347"
        rx="570"
        ry="91"
        fill="#127372"
        stroke="#72f4e1"
        strokeWidth="4"
      />
    </svg>
  )
}
