/* Pricing page: monthly/yearly switch. Local only; no storage or network.
   Without this script the switch stays hidden and both intervals are listed. */
(() => {
  const toggle = document.querySelector('[data-interval-toggle]');
  if (!toggle) return;
  const choices = [...toggle.querySelectorAll('[data-interval-choice]')];
  const options = [...document.querySelectorAll('[data-interval-option]')];
  function select(interval) {
    choices.forEach(choice => choice.setAttribute('aria-pressed', String(choice.dataset.intervalChoice === interval)));
    options.forEach(option => { option.hidden = option.dataset.intervalOption !== interval; });
  }
  choices.forEach(choice => choice.addEventListener('click', () => select(choice.dataset.intervalChoice)));
  toggle.hidden = false;
  select(choices.find(choice => choice.getAttribute('aria-pressed') === 'true')?.dataset.intervalChoice || 'month');
})();
