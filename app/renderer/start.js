// The start screen owns no project state. File changes use the normal editor
// path including draft flushes, unsaved-change checks and native cancellation.
(() => {
  const dialog = document.createElement('dialog');
  dialog.id = 'first-open';
  dialog.setAttribute('aria-labelledby','start-heading');
  const icon = path => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
  dialog.innerHTML = `
    <div class="start-layout">
      <section class="start-choices">
        <div class="start-brand"><b><i></i></b>原搭</div>
        <h1 id="start-heading">开始设计原型</h1>
        <p>在本机编辑，随时预览和导出。</p>
        <button id="start-blank" autofocus>${icon('M12 5v14M5 12h14')}新建空白原型</button>
        <button id="start-local">${icon('M3 18V5h7l2 3h9v3M3 19l3-8h16l-3 8Z')}打开本地工程<span></span></button>
        <button id="start-pair">${icon('M3 5h7v14H3zM14 5h7v14h-7M8 12h10m-3-3 3 3-3 3')}从两页跳转开始<span>活动预约</span></button>
        <div id="start-error" role="alert" hidden></div>
        <small>稍后可从「帮助 → 开始与示例」返回。</small>
      </section>
      <section class="start-example">
        <svg viewBox="0 0 380 206" role="img" aria-label="周末放映室的海岸与灯塔">
          <defs><linearGradient id="sunset" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ff8263"/><stop offset="1" stop-color="#ffdd98"/></linearGradient></defs>
          <path fill="url(#sunset)" d="M0 0H380V206H0Z"/>
          <circle fill="#fff1b0" cx="263" cy="90" r="55"/>
          <path fill="#ce543a" d="M0 104L110 74L168 90L198 84L267 119L340 74L380 80V145H0Z"/>
          <path fill="#2e8186" d="M0 117H380V206H0Z"/>
          <path stroke="#ffdf94" stroke-width="3" d="M230 122h70m-62 7h40m-34 7h46m-52 7h35m-20 8h32m-32 8h10"/>
          <path fill="#155362" d="M0 64L61 96L117 99L193 123L69 137L167 155L0 184Z"/>
          <path fill="#fff1ca" d="M76 98L79 49H90L93 98Z"/>
          <path fill="#142c40" d="M74 49H95V40H86V29H83V40H74ZM0 140L78 158L130 185L197 184L271 165L334 124L380 112V206H0Z"/>
          <path fill="#ffdd95" d="M79 42H90V48H79Z"/>
          <path stroke="#142c40" fill="none" stroke-width="2" d="M137 51l7 3 6-6m15-13 8 3 7-6"/>
        </svg>
        <div class="start-copy">
          <strong>周末放映室</strong><span>交互示例</span>
          <p>选一个座位，生成入场券。回到画布就能改文字和跳转规则，原示例保持不变。</p>
          <div><button id="start-preview">${icon('M6 4l13 8L6 20Z')}试用交互</button>
          <button id="start-example">编辑副本</button></div>
        </div>
      </section>
      <button id="start-close" aria-label="关闭开始页" title="关闭开始页 (Esc)">${icon('M6 6l12 12M6 18 18 6')}</button>
    </div>`;
  document.body.append(dialog);
  const E = () => window.YuandaEditor;
  const hint = document.querySelector('.canvas-hint');
  const previous = hint.textContent;
  let busy=false, tutorialId=null;
  const messages = {
    blank:'点工具栏添加元件，双击文字修改',
    pair:'点右上角「预览」，试试预约与返回',
    cinema:'双击改字，选中按钮到「交互」查看规则'
  };
  function show(reason='') {
    if (busy || dialog.open || document.querySelector('dialog[open]')) return;
    dialog.querySelector('#start-local span').textContent=E().shortcutLabel('Ctrl+O');
    const error = dialog.querySelector('#start-error');
    error.textContent=reason;
    error.hidden=!reason;
    dialog.showModal();
    try { localStorage.setItem('yuanda.startSeen','1'); } catch {}
  }
  function auto(state) {
    if (state?.recoveryNotice) {
      // Keep the editor and any text-conflict dialog available.
      const notice=document.createElement('aside');
      notice.id='recovery-notice';
      notice.setAttribute('role','alert');
      notice.textContent=state.recoveryNotice;
      const close=document.createElement('button');
      close.textContent='知道了';
      close.onclick=()=>notice.remove();
      notice.append(close);
      document.body.append(notice);
      return;
    }
    if (!state?.showStart || state.dirty || state.filePath || state.revision!==E().getState()?.revision) return;
    try { if (localStorage.getItem('yuanda.startSeen')==='1'||localStorage.getItem('yuanda.pendingTextDraft')) return; } catch {}
    show();
  }
  document.addEventListener('yuanda:editorchange',()=>{
    if (tutorialId && E().getState()?.project.id!==tutorialId) {
      hint.textContent=previous;
      tutorialId=null;
    }
  });
  async function choose(kind, preview=false) {
    if (busy) return;
    busy=true;
    const lastError = document.querySelector('#toast-stack .toast.error:last-child');
    dialog.close();
    try {
      const result = kind==='open' ? await E().invoke('openProject') : await E().invoke('newProject',kind);
      if (!result) {
        // invoke reports failed operations as toasts. A reopened modal hides them.
        // A cancelled file picker returns null without producing a new error.
        const error = document.querySelector('#toast-stack .toast.error:last-child');
        const reason = error && error !== lastError
          ? kind==='cinema' ? '示例未能打开，请检查「周末放映室.yuanda」是否完整，或选择其他工程。' : error.textContent
          : '';
        busy=false;
        show(reason);
        return;
      }
      if (messages[kind]) {
        tutorialId=result.project.id;
        hint.textContent=messages[kind];
      }
      E().fitPage();
      if (preview) await E().exportFile('preview');
    } finally { busy=false; }
  }
  for (const [id,kind] of Object.entries({blank:'blank',local:'open',pair:'pair',example:'cinema',preview:'cinema'}))
    dialog.querySelector('#start-'+id).onclick=()=>choose(kind,id==='preview');
  dialog.addEventListener('keydown',event=>{
    if ((event.metaKey||event.ctrlKey) && event.key.toLowerCase()==='o') {
      event.preventDefault();
      event.stopPropagation();
      choose('open');
    }
  });
  dialog.querySelector('#start-close').onclick=()=>dialog.close();
  window.YuandaStart={auto,show};
})();
