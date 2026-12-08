import type { Config } from 'tailwindcss'
import tailwindcssAnimate from 'tailwindcss-animate'

export default {
  darkMode: ['class'],
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}'
  ],
  theme: {
    extend: {
      colors: {
        primary: '#FFF5E8',
        primaryAccent: '#1B1512',
        brand: '#FB923C',
        background: {
          DEFAULT: '#15110F',
          secondary: '#241B17'
        },
        secondary: '#FFF5E8',
        border: 'rgba(var(--color-border-default))',
        accent: '#2A1E18',
        muted: '#C4A996',
        destructive: '#FB7185',
        positive: '#86EFAC'
      },
      fontFamily: {
        geist: 'var(--font-geist-sans)',
        dmmono: 'var(--font-dm-mono)'
      },
      borderRadius: {
        xl: '10px'
      }
    }
  },
  plugins: [tailwindcssAnimate]
} satisfies Config
