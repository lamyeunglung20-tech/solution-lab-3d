import { DOSE, MAX_ADDED, SAMPLES, measure, milestone } from './model.js';

const element = id => document.getElementById(id);
const add = element('add');
const reset = element('reset');
const stage = element('stage');
const stageTitle = element('stage-title');
const sampleView = element('sample-view');
const samplesInView = document.querySelectorAll('[data-sample]');
const fallback = element('fallback');
const viewControls = element('view-controls');
const predictionBox = element('prediction');
const predictionButtons = Array.from(predictionBox.querySelectorAll('button'));
const gameResult = element('game-result');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let scene;
let total = 0;
let prediction;
let pending = false;
let run = 0;

function useFallback() {
  scene = undefined;
  fallback.hidden = false;
  viewControls.hidden = true;
  stageTitle.textContent = '實驗台';
}

function showResults() {
  const selected = sampleView.value;
  element('total').textContent = total;
  const message = milestone(total, prediction, selected);
  const headline = element('milestone');
  const isNew = Boolean(message) && headline.textContent !== message;
  headline.textContent = message;
  gameResult.hidden = !message;
  if (isNew) {
    delete gameResult.dataset.new;
    requestAnimationFrame(() => { gameResult.dataset.new = 'true'; });
  }

  const statuses = [];
  for (const { id, name, capacity } of SAMPLES) {
    const result = measure(total, capacity);
    const justSaturated = result.saturated && result.solid === 0;
    element(id + '-dissolved').textContent = result.dissolved;
    element(id + '-solid').textContent = result.solid;
    const card = element(id + '-card');
    card.dataset.saturated = result.saturated;
    card.dataset.newlySaturated = justSaturated;
    element(id + '-state').textContent = justSaturated ? '剛飽和' : result.saturated ? '已飽和'
      : total === 0 ? '未加糖' : '未飽和';
    if (selected === 'both' || selected === id) {
      statuses.push(name + '已溶解 ' + result.dissolved + ' 克，杯底有 ' + result.solid + ' 克');
    }
    fallback.querySelector('.' + id + '-fallback').style.setProperty(
      '--sediment', result.solid > 0 ? Math.min(6 + result.solid / 10, 25) + '%' : '0%',
    );
  }
  element('announcement').textContent = total > 0 ? [message, ...statuses].filter(Boolean).join('。') : '';
}

function updateControls() {
  const finished = total >= MAX_ADDED;
  stage.dataset.pouring = pending;
  predictionBox.hidden = pending || total > 0;
  add.setAttribute('aria-disabled', String(pending || finished));
  element('add-label').textContent = pending ? '觀察糖溶解…'
    : finished ? '已完成加糖' : '每杯加 ' + DOSE + ' g 糖';
  reset.disabled = total === 0 && !pending;
}

function updateView() {
  const selected = sampleView.value;
  const single = selected !== 'both';
  stage.closest('.experiment').dataset.singleView = single;
  for (const item of samplesInView) {
    item.hidden = single && item.dataset.sample !== selected;
  }
  const label = SAMPLES.find(({ id }) => id === selected)?.name ?? '冷水與熱水';
  element('view').setAttribute('aria-label', label + '的 3D 燒杯');
  scene?.setView(selected);
}

for (const button of predictionButtons) {
  button.addEventListener('click', () => {
    prediction = prediction === button.dataset.choice ? undefined : button.dataset.choice;
    for (const option of predictionButtons) {
      option.setAttribute('aria-pressed', String(option.dataset.choice === prediction));
    }
  });
}

add.addEventListener('click', async () => {
  if (pending || total >= MAX_ADDED) return;
  const currentRun = ++run;
  const nextTotal = total + DOSE;
  const samples = SAMPLES.map(({ capacity }) => ({
    before: measure(total, capacity),
    after: measure(nextTotal, capacity),
  }));
  pending = true;
  updateControls();

  if (scene) {
    try {
      if (reducedMotion.matches) scene.setResidue(samples.map(({ after }) => after.solid));
      else await scene.pour(samples);
    } catch (error) {
      console.warn('Switching to the simplified experiment view', error);
      useFallback();
    }
  }
  if (run !== currentRun) return;

  total = nextTotal;
  pending = false;
  showResults();
  updateControls();
});

reset.addEventListener('click', () => {
  run += 1;
  total = 0;
  prediction = undefined;
  for (const option of predictionButtons) option.setAttribute('aria-pressed', 'false');
  pending = false;
  scene?.setResidue([0, 0]);
  showResults();
  updateControls();
  add.focus();
});

element('reset-view').addEventListener('click', () => scene?.resetView());
sampleView.addEventListener('change', () => {
  updateView();
  showResults();
});
showResults();
updateControls();
updateView();

try {
  const { createScene } = await import('./scene.js');
  scene = createScene(element('view'), reducedMotion, useFallback);
  viewControls.hidden = false;
  scene.setResidue(SAMPLES.map(({ capacity }) => measure(total, capacity).solid));
  updateView();
} catch (error) {
  console.warn('3D view unavailable', error);
  useFallback();
}
