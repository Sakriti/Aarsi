export const FINISHES = {
  silver: { name: 'Silver', base: '#C8CCD4', light: '#F6F7FA', dark: '#7F8696', note: 'Brushed aluminium, cool and quiet.' },
  black:  { name: 'Charcoal',  base: '#2B2833', light: '#6B667A', dark: '#0E0C12', note: 'Matte charcoal, low-key.' },
  gold:   { name: 'Gold',   base: '#E3BF93', light: '#FBEBD6', dark: '#B4835A', note: 'Champagne gold, warm and soft.' },
  pink:   { name: 'Pink',   base: '#EDB5C8', light: '#FFE9F1', dark: '#BC7D95', note: 'Powder pink, with a satin sheen.' },
}
export const MODELS = [
  { id: 'base', name: 'Aarsi Tray', price: 7499, blurb: 'The weighing tray on its own. Your phone is the screen.' },
  { id: 'lite', name: 'Aarsi Lite', price: 14999, blurb: 'A 45 cm mirror that docks into the tray, with a gram readout on the glass.', tag: 'Most chosen' },
  { id: 'long', name: 'Aarsi Long', price: 24999, blurb: 'A 70 cm mirror on a longer seven-slot tray, with a camera and two profiles.' },
]
export const SPECS = [
  ['Weighing slots, each with its own sensor', '5', '5', '7'],
  ['Splash resistance', 'IPX4, with drain channels', 'IPX4, with drain channels', 'IPX4, with drain channels'],
  ['Mirror', 'No', '45 cm', '70 cm'],
  ['Mirror lifts off to hang on a wall', '–', 'Yes', 'Yes'],
  ['Gram readout', 'In the app', 'On the glass', 'On the glass'],
  ['Dose, clash and run-out alerts', 'Yes', 'Yes', 'Yes'],
  ['Weekly skin scan', 'Phone camera', 'Phone camera', 'Built-in camera with shutter'],
  ['Scan lighting', 'Your room light', 'Daylight ring light, face guide', 'Daylight ring light, face guide'],
  ['Profiles', '1', '1', '2'],
  ['Power', 'Battery, USB-C', 'Battery, USB-C', 'Plugs into the wall'],
  ['Battery life', 'About 3 months', 'About 3 weeks', '–'],
  ['Full charge', '2 hours', '3 hours', '–'],
  ['Weight', '0.9 kg', '3.4 kg', '5.6 kg'],
]
export const READOUTS = [
  { k: 'Dose', big: '0.48 g', small: 'Retinol serum, target 0.50 g', bar: 96, tone: 'ok' },
  { k: 'Clash', big: 'Wait 20 min', small: 'Acid toner used. Retinol may sting if layered now.', bar: 35, tone: 'warn' },
  { k: 'Running low', big: '6 days', small: 'Sunscreen left, at the rate you use it', bar: 18, tone: 'warn' },
  { k: 'Is it working', big: 'Week 8', small: 'Redness down since you started the toner', bar: 72, tone: 'ok' },
]
export const inr = (n) => '₹' + n.toLocaleString('en-IN')

export const RECS = [
  { shape: 'serum', name: 'Niacinamide serum', zone: 'For midday shine on the T-zone', dose: '0.35 g', when: 'mornings' },
  { shape: 'pump', name: 'Ceramide lotion', zone: 'For tight, flaky cheeks', dose: '0.80 g', when: 'nights' },
  { shape: 'jar', name: 'Barrier balm', zone: 'For dry patches beside the nose', dose: '0.40 g', when: 'nights' },
  { shape: 'mist', name: 'Sunscreen SPF 50', zone: 'For every zone, every morning', dose: '1.20 g', when: 'mornings' },
  { shape: 'oil', name: 'Retinal serum', zone: 'For texture along the chin', dose: '0.25 g', when: 'alternate nights' },
]
