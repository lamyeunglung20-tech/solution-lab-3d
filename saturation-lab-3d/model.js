export const DOSE = 50;
export const MAX_ADDED = 400;

export const SAMPLES = [
  { id: 'cold', name: '冷水', capacity: 200 },
  { id: 'warm', name: '熱水', capacity: 300 },
];

export function measure(total, capacity) {
  return {
    dissolved: Math.min(total, capacity),
    solid: Math.max(total - capacity, 0),
    saturated: total >= capacity,
  };
}

export function milestone(total, prediction, view = 'both') {
  const sample = SAMPLES.find(({ id }) => id === view);
  if (sample) {
    const result = measure(total, sample.capacity);
    if (!result.saturated) return '';
    if (view === 'cold' && result.solid === 0 && prediction === 'cold') {
      return '估中！冷水先達到飽和';
    }
    const state = result.solid === 0 ? '剛達到飽和' : '已飽和';
    return sample.name + '杯的糖溶液' + state;
  }

  const [cold, warm] = SAMPLES.map(({ capacity }) => measure(total, capacity));

  if (!cold.saturated) return '';
  if (cold.solid === 0) {
    if (prediction === 'cold') return '估中！冷水先達到飽和';
    return '冷水先達到飽和！';
  }
  if (!warm.saturated) return '新加的糖留在冷水杯底';
  if (warm.solid === 0) return '熱水也達到飽和！';
  return '兩杯的糖溶液都已飽和';
}
