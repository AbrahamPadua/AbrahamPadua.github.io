export function catalogue(section: HTMLElement) {
  const controls = section.querySelector<HTMLElement>('.catalogue-controls')!;
  const footer = section.querySelector<HTMLElement>('.catalogue-footer')!;
  const result = footer.querySelector<HTMLElement>('[role=status]')!;
  const button = footer.querySelector('button')!;
  const input = controls.querySelector('input')!;
  const format = controls.querySelector<HTMLSelectElement>('[name=format]')!;
  const status = controls.querySelector<HTMLSelectElement>('[name=status]')!;
  const normalize = (term: string) => term.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const rows = [...section.querySelectorAll<HTMLDetailsElement>('.course')].map(row => ({
    row, text: normalize((row.textContent ?? '') + row.dataset.format),
  }));
  let showAll = false;
  let linked: HTMLDetailsElement | undefined;

  function render() {
    const query = normalize(input.value);
    const searching = !!(query || format.value || status.value);
    let visible = 0;
    for (const { row, text } of rows) {
      const d = row.dataset;
      const category = !format.value || d.format === format.value;
      const matchesStatus = !status.value || d.status === status.value ||
        (status.value === 'Independent study' && d.independent === 'true');
      const include = (searching || showAll || row === linked || d.featured === 'true') && category && matchesStatus && text.includes(query);
      row.hidden = !include;
      if (include) visible++;
    }
    result.textContent = !visible ? 'No matches' : searching ?
      visible + (visible === 1 ? ' match' : ' matches') :
      showAll ? visible + ' entries' : 'Selected entries';
    button.textContent = searching ? 'Clear filters' : showAll ? 'Show selection' : 'Full catalogue';
  }

  function clear() { input.value = format.value = status.value = ''; }

  function revealLinkedCourse() {
    if (!location.hash.startsWith('#course-')) return;
    const target = rows.find(({row}) => '#' + row.id === location.hash)?.row;
    if (!target) return;
    clear();
    linked = target;
    render();
    target.open = true;
    target.scrollIntoView({ block: 'center' });
    target.querySelector('summary')?.focus({ preventScroll: true });
  }

  controls.addEventListener('input', render);
  button.addEventListener('click', () => {
    const searching = !!(input.value || format.value || status.value);
    if (searching) clear();
    else showAll = !showAll;
    render();
    if (!showAll || searching) {
      section.scrollIntoView({ block: 'start' });
      input.focus({ preventScroll: true });
    } else {
      const next = rows.find(({row}) => row.dataset.featured !== 'true')?.row;
      next?.querySelector('summary')?.focus({ preventScroll: true });
      next?.scrollIntoView({ block: 'center' });
    }
  });
  controls.hidden = false;
  footer.hidden = false;
  render();
  revealLinkedCourse();
  window.addEventListener('hashchange', revealLinkedCourse);
  window.addEventListener('pageshow', event => { if (event.persisted) render(); });
}
