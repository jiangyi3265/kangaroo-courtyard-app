export function hopAge(phase) {
  return phase == null || phase >= 4 ? 'adult' : phase === 3 ? 'teen' : 'baby'
}
