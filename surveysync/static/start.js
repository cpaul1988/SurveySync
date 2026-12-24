/* Use the normal project guards and module routing, including the embedded field book. */
window.startPage = (() => {
  'use strict';
  const tasks = {
    book: ['FieldBookSync','fieldbook:dashboard','Field books'],
    control: ['ControlSync','control','Average & QC'],
    map: ['FieldBookSync','fieldbook:map','Map & network'],
    qa: ['Home','qa','Project health'],
    review: ['FieldBookSync','fieldbook:review','Review structures'],
    export: ['ReportSync','reportsAdvanced','Deliverables']
  };
  const key = project => project?.project_id && 'ss-last-task:' + project.project_id;
  let generation = 0;
  function remember(module, view) {
    const item = Object.entries(tasks).find(([,v]) => v[0] === module && v[1] === view);
    const id = key(statusData.project);
    if (item && id) {
      try { localStorage.setItem(id, item[0]); } catch { /* Storage is optional. */ }
      resume(item[0]);
    }
  }
  function resume(task) {
    const button = $('#jobResume');
    button.hidden = !Object.hasOwn(tasks, task);
    if (!button.hidden) {
      button.textContent = 'Continue · ' + tasks[task][2];
      button.onclick = () => go(task);
    }
  }
  function go(task) {
    if (!statusData.project) return runCommand('open-project');
    const [module, view, label] = tasks[task];
    activeModule = module;
    $$('.module-tab').forEach(b => b.classList.toggle('active', b.dataset.module === module));
    switchView(view,label);
    history.replaceState(null,'',module === 'Home' ? '/' : '/?module=' + encodeURIComponent(module));
  }
  async function render(project) {
    const version = ++generation;
    const recent = $('#jobRecents');
    $('#jobHeading').textContent = project?.name || 'What are you working on today?';
    const count = project?.counts || {};
    $('#jobSummary').textContent = project ?
      [project.crs || 'Coordinate system not set', (count.points ?? 0) + ' points',
       (count.open_qa ?? 0) + ' open checks'].join(' · ') :
      'Open or create a project to get started.';
    let last;
    try { if (key(project)) last = localStorage.getItem(key(project)); } catch { /* Optional. */ }
    resume(last);
    $$('#jobTasks [data-task]').forEach(button => {
      button.onclick = () => go(button.dataset.task);
      button.disabled = !project;
      button.title = project ? '' : 'Open a project first';
    });
    try {
      const data = await api('/api/v9/projects/recent');
      if (generation !== version) return;
      const projects = data.projects.filter(p => !p.active && p.valid && p.exists).slice(0,4);
      recent.textContent = projects.length ? '' : 'No other recent projects.';
      for (const item of projects) {
        const button = document.createElement('button');
        button.className = 'secondary';
        button.textContent = item.name || item.path;
        button.title = item.path;
        button.onclick = async () => {
          if (version !== generation) return;
          const buttons = [...recent.querySelectorAll('button')];
          buttons.forEach(b => b.disabled = true);
          button.textContent = 'Opening…';
          try {
            await jpost('/api/v9/project/open',{path:item.path});
            await refresh();
          } catch (e) {
            toast(e.message);
          } finally {
            buttons.forEach(b => b.disabled = false);
            button.textContent = item.name || item.path;
          }
        };
        recent.append(button);
      }
    } catch {
      if (generation === version) recent.textContent = 'Use Open project to browse your folders.';
    }
  }
  return {remember, render};
})();
